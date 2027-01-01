import type {
  ContentPackFull,
  ContentPackMeta,
  Difficulty,
  TabooCard,
} from "@raucous/shared";
import { TabooCardSchema, TEAM_PRESETS } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameEffect,
  GameParticipant,
  StateViewer,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type { TabooAction, TabooConfig, TabooView } from "../shared/index.js";
import {
  DEFAULT_TABOO_CONFIG,
  summarizeTurnCards,
  tabooDifficultyLabel,
  tabooOutcomeLabel,
  TABOO_BUILTIN_PACK_IDS,
  TABOO_DEFAULT_PACK_IDS,
  TABOO_MANIFEST,
  TabooActionSchema,
  TabooConfigSchema,
} from "../shared/index.js";
import {
  createInitialState,
  getBuiltinTabooPack,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  isPlayableTabooCard,
  projectState,
  TABOO_BUILTIN_PACKS,
  TABOO_TURN_TIMER_ID,
  tabooServerModule,
} from "../server/index.js";
import type { TabooState } from "../server/index.js";

/* -------------------------------------------------------------------------- */
/* Test fixtures & helpers                                                    */
/* -------------------------------------------------------------------------- */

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

function participant(
  id: string,
  overrides: Partial<GameParticipant> = {},
): GameParticipant {
  return {
    id,
    nickname: id.charAt(0).toUpperCase() + id.slice(1),
    avatarColor: "terracotta",
    avatarIcon: "op_shade",
    isGm: false,
    gmMode: "playing",
    connected: true,
    clubProfileId: null,
    ...overrides,
  };
}

const ADA = participant("ada", { nickname: "Ada", avatarColor: "terracotta", avatarIcon: "op_shade" });
const BEN = participant("ben", { nickname: "Ben", avatarColor: "sage", avatarIcon: "op_spark" });
const CY = participant("cy", { nickname: "Cy", avatarColor: "cobalt", avatarIcon: "op_nova" });
const DEE = participant("dee", { nickname: "Dee", avatarColor: "ochre", avatarIcon: "op_rico" });
const EVE = participant("eve", { nickname: "Eve", avatarColor: "rust", avatarIcon: "op_blitz" });
const FIN = participant("fin", { nickname: "Fin", avatarColor: "plum", avatarIcon: "op_chill" });
const MOD_GM = participant("gm-mod", {
  nickname: "Mod",
  avatarColor: "plum",
  avatarIcon: "op_scout",
  isGm: true,
  gmMode: "moderating",
});
const PLAY_GM = participant("gm-play", {
  nickname: "PlayGM",
  avatarColor: "pine",
  avatarIcon: "op_drift",
  isGm: true,
  gmMode: "playing",
});

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? TABOO_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "ABCD",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<TabooConfig> = {}): TabooConfig {
  return TabooConfigSchema.parse({ ...DEFAULT_TABOO_CONFIG, ...partial });
}

function setup(
  participants: readonly GameParticipant[],
  configPartial: Partial<TabooConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; config: TabooConfig; initial: TabooState } {
  const ctx = makeCtx(participants, options);
  const config = parseConfig(configPartial);
  const initial = createInitialState(ctx, config).state;
  return { ctx, config, initial };
}

function actorOf(p: GameParticipant): GameActor {
  return { participantId: p.id, isGm: p.isGm, gmMode: p.gmMode };
}

function viewerOf(p: GameParticipant): StateViewer {
  return {
    kind: "participant",
    participantId: p.id,
    isGm: p.isGm,
    gmMode: p.gmMode,
  };
}

const STAGE_VIEWER: StateViewer = { kind: "stage" };

function act(
  ctx: GameContext,
  state: TabooState,
  actor: GameActor,
  action: TabooAction,
) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function startGame(
  participants: readonly GameParticipant[],
  configPartial: Partial<TabooConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
  actor: GameActor = actorOf(MOD_GM),
): { ctx: GameContext; handoff: TabooState } {
  const { ctx, initial } = setup(participants, configPartial, options);
  const result = act(ctx, initial, actor, { type: "start_game" });
  if (result.error) throw new Error(`startGame failed: ${result.error}`);
  return { ctx, handoff: result.state };
}

function beginTurn(
  ctx: GameContext,
  handoff: TabooState,
  actor: GameActor = actorOf(MOD_GM),
): { state: TabooState; effects: GameEffect[] | undefined } {
  const result = act(ctx, handoff, actor, { type: "start_turn" });
  if (result.error) throw new Error(`beginTurn failed: ${result.error}`);
  return { state: result.state, effects: result.effects };
}

interface CustomCardInput {
  word: string;
  forbidden: string[];
  category?: string;
  difficulty?: Difficulty;
}

function customPack(
  id: string,
  cards: readonly CustomCardInput[],
  gameId = "taboo",
): ContentPackFull<TabooCard> {
  const items: TabooCard[] = cards.map((c, index) => ({
    id: `${id}-${String(index + 1).padStart(2, "0")}`,
    word: c.word,
    forbidden: [...c.forbidden],
    category: c.category ?? "Custom",
    difficulty: c.difficulty ?? "medium",
  }));
  return {
    id,
    gameId,
    title: `Pack ${id}`,
    description: "Test pack",
    category: "Custom",
    isBuiltin: false,
    itemCount: items.length,
    authorProfileId: null,
    authorName: null,
    createdAt: 1,
    updatedAt: 1,
    items,
  };
}

function rawPack(id: string, rawItems: unknown[]): ContentPackFull {
  return {
    id,
    gameId: "taboo",
    title: `Pack ${id}`,
    description: "Raw test pack",
    category: "Custom",
    isBuiltin: false,
    itemCount: rawItems.length,
    authorProfileId: null,
    authorName: null,
    createdAt: 1,
    updatedAt: 1,
    items: rawItems,
  };
}

const SYNTHETIC_CARDS: CustomCardInput[] = [
  {
    word: "Zyxword",
    forbidden: ["Qwforone", "Qwfortwo", "Qwforthr", "Qwforfour"],
    category: "Zyxcat",
    difficulty: "medium",
  },
  {
    word: "Blargh",
    forbidden: ["Qwblar1", "Qwblar2", "Qwblar3", "Qwblar4"],
    category: "Zyxcat",
    difficulty: "easy",
  },
  {
    word: "Fizzbop",
    forbidden: ["Qwfizz1", "Qwfizz2", "Qwfizz3", "Qwfizz4"],
    category: "Zyxcat",
    difficulty: "hard",
  },
];

const SYNTH_PACK = customPack("synth", SYNTHETIC_CARDS);

function viewOf(state: TabooState, viewer: StateViewer): TabooView {
  return projectState(state, viewer);
}

/* -------------------------------------------------------------------------- */
/* 1. Manifest, config & action schemas                                       */
/* -------------------------------------------------------------------------- */

describe("Taboo manifest & schemas", () => {
  it("exposes the required manifest contract", () => {
    expect(TABOO_MANIFEST).toEqual({
      id: "taboo",
      name: "Taboo",
      tagline: "Describe the word — don't slip on the forbidden list!",
      description:
        "Fast-paced team Taboo with live opposing-team Buzzer Police phones. Features the No Talk Am! (Naija) edition by default, plus Global Party and custom regional packs.",
      icon: "ban",
      accentColor: "#E05A3A",
      minPlayers: 4,
      maxPlayers: 24,
      supportsLeaderboard: true,
      supportsTeams: true,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Describe the word without saying any forbidden word on the card.",
        "Got It scores +1, a Taboo buzz costs −1, and passes stay within your limit.",
        "Most points after every team takes its turns wins the crown.",
      ],
    });
  });

  it("re-exports the shared contract from the package root", () => {
    expect(rootExports.TABOO_GAME_ID).toBe("taboo");
    expect(rootExports.TABOO_MANIFEST).toBe(TABOO_MANIFEST);
    expect(rootExports.DEFAULT_TABOO_CONFIG.turnSeconds).toBe(60);
  });

  it("applies documented config defaults", () => {
    const parsed = TabooConfigSchema.parse({});
    expect(parsed).toEqual({
      packIds: ["builtin-taboo-lagos", "builtin-taboo-food", "builtin-taboo-culture"],
      teamCount: 2,
      turnSeconds: 60,
      roundsPerTeam: 2,
      tabooPenalty: 1,
      passLimit: 3,
      useRoomTeams: true,
    });
    expect(DEFAULT_TABOO_CONFIG).toEqual(parsed);
    expect([...TABOO_DEFAULT_PACK_IDS]).toEqual([
      "builtin-taboo-lagos",
      "builtin-taboo-food",
      "builtin-taboo-culture",
    ]);
  });

  it("rejects out-of-range config values", () => {
    expect(TabooConfigSchema.safeParse({ teamCount: 1 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ teamCount: 5 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ turnSeconds: 44 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ turnSeconds: 91 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ roundsPerTeam: 0 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ roundsPerTeam: 5 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ tabooPenalty: 2 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ tabooPenalty: -1 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ passLimit: -2 }).success).toBe(false);
    expect(TabooConfigSchema.safeParse({ passLimit: 6 }).success).toBe(false);
  });

  it("parses every action type and rejects malformed actions", () => {
    const actions: TabooAction[] = [
      { type: "start_game" },
      { type: "start_turn" },
      { type: "got_it" },
      { type: "buzz_taboo" },
      { type: "pass" },
      { type: "pause_timer" },
      { type: "resume_timer" },
      { type: "end_turn" },
      { type: "next_turn" },
      { type: "end_game" },
      { type: "gm_shuffle_teams" },
      { type: "gm_assign_team", participantId: "ada", teamId: TEAM_PRESETS[0].id },
    ];
    for (const action of actions) {
      expect(TabooActionSchema.parse(action)).toEqual(action);
    }
    expect(TabooActionSchema.safeParse({ type: "dance" }).success).toBe(false);
    expect(
      TabooActionSchema.safeParse({ type: "gm_assign_team", participantId: "", teamId: "x" })
        .success,
    ).toBe(false);
    expect(
      TabooActionSchema.safeParse({ type: "gm_assign_team", participantId: "ada", teamId: "" })
        .success,
    ).toBe(false);
  });

  it("exposes small shared label & count helpers", () => {
    expect(tabooDifficultyLabel("easy")).toBe("Easy");
    expect(tabooDifficultyLabel("medium")).toBe("Medium");
    expect(tabooDifficultyLabel("hard")).toBe("Hard");
    expect(tabooOutcomeLabel("got_it")).toBe("Got It");
    expect(tabooOutcomeLabel("taboo")).toBe("Taboo Buzzed");
    expect(tabooOutcomeLabel("passed")).toBe("Passed");
    expect(
      summarizeTurnCards([
        { outcome: "got_it" },
        { outcome: "taboo" },
        { outcome: "passed" },
        { outcome: "taboo" },
      ]),
    ).toEqual({ gotIt: 1, taboo: 2, passed: 1 });
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Curated built-in packs                                                  */
/* -------------------------------------------------------------------------- */

describe("Curated built-in taboo packs", () => {
  it("ships four curated packs with 44 cards each (176 total)", () => {
    expect(TABOO_BUILTIN_PACKS).toHaveLength(4);
    expect(TABOO_BUILTIN_PACKS.map((p) => p.id)).toEqual([...TABOO_BUILTIN_PACK_IDS]);
    expect(TABOO_BUILTIN_PACKS.map((p) => p.title)).toEqual([
      "Lagos Street & Everyday Naija",
      "Owambe, Food & Slang",
      "Afrobeats, Nollywood & Icons",
      "Global Party Mix",
    ]);

    let total = 0;
    for (const pack of TABOO_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("taboo");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(44);
      expect(pack.itemCount).toBe(44);
      total += pack.items.length;
    }
    expect(total).toBeGreaterThanOrEqual(100);
    expect(total).toBe(176);
  });

  it("validates every card: schema, unique ids, no forbidden word equals the target or is empty", () => {
    const seenIds = new Set<string>();
    for (const pack of TABOO_BUILTIN_PACKS) {
      const difficulties = new Set(pack.items.map((item) => item.difficulty));
      expect(difficulties.has("easy")).toBe(true);
      expect(difficulties.has("medium")).toBe(true);
      expect(difficulties.has("hard")).toBe(true);

      const words = new Set<string>();
      for (const item of pack.items) {
        const parsed = TabooCardSchema.safeParse(item);
        expect(parsed.success).toBe(true);
        expect(isPlayableTabooCard(item)).toBe(true);
        expect(seenIds.has(item.id)).toBe(false);
        seenIds.add(item.id);

        const word = item.word.trim();
        expect(word.length).toBeGreaterThan(0);
        expect(words.has(word.toLowerCase())).toBe(false);
        words.add(word.toLowerCase());
        expect(item.category.trim().length).toBeGreaterThan(0);
        expect(item.forbidden.length).toBeGreaterThanOrEqual(3);
        expect(item.forbidden.length).toBeLessThanOrEqual(6);

        const forbiddenSeen = new Set<string>();
        for (const forbidden of item.forbidden) {
          const trimmed = forbidden.trim();
          expect(trimmed.length).toBeGreaterThan(0);
          expect(trimmed.toLowerCase()).not.toBe(word.toLowerCase());
          expect(forbiddenSeen.has(trimmed.toLowerCase())).toBe(false);
          forbiddenSeen.add(trimmed.toLowerCase());
        }
      }
    }
    expect(seenIds.size).toBe(176);
  });

  it("keeps target words unique across all built-in packs with 5 crisp forbidden words per card", () => {
    const seenWords = new Map<string, string>();
    const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

    for (const pack of TABOO_BUILTIN_PACKS) {
      for (const item of pack.items) {
        const wordKey = normalize(item.word);
        const existing = seenWords.get(wordKey);
        expect(existing, `duplicate target word: ${item.id} (${item.word})`).toBeUndefined();
        seenWords.set(wordKey, item.id);

        expect(item.word.trim().length).toBeGreaterThan(0);
        expect(item.forbidden).toHaveLength(5);

        const forbiddenSeen = new Set<string>();
        for (const forbidden of item.forbidden) {
          const key = normalize(forbidden);
          expect(key.length).toBeGreaterThan(0);
          expect(key, `${item.id} repeats its own target word in forbidden`).not.toBe(wordKey);
          expect(
            forbiddenSeen.has(key),
            `${item.id} duplicates forbidden word "${forbidden}"`,
          ).toBe(false);
          forbiddenSeen.add(key);
        }
      }
    }

    expect(seenWords.size).toBe(176);
  });

  it("includes the spec's Naija vocabulary across the themed packs", () => {
    const wordsByPack = new Map(
      TABOO_BUILTIN_PACKS.map((pack) => [pack.id, pack.items.map((item) => item.word)]),
    );
    const lagos = wordsByPack.get("builtin-taboo-lagos") ?? [];
    for (const word of [
      "Danfo",
      "Agbero",
      "Okada",
      "Keke Napep",
      "Go-Slow",
      "Up NEPA",
      "Sapa",
      "Japa",
      "Third Mainland Bridge",
      "Balogun Market",
      "Pure Water",
      "Lastma",
      "Computer Village",
      "Victoria Island",
    ]) {
      expect(lagos).toContain(word);
    }

    const food = wordsByPack.get("builtin-taboo-food") ?? [];
    for (const word of [
      "Owambe",
      "Party Jollof",
      "Suya",
      "Small Chops",
      "Aso-Ebi",
      "Amala & Ewedu",
      "Pounded Yam",
      "Egusi Soup",
      "Moi Moi",
      "Akara",
      "Puff-Puff",
      "Chin-Chin",
      "Zobo",
      "Chapman",
      "Asun",
      "Nkwobi",
      "Pepper Soup",
      "Ewa Agoyin",
      "Boli & Groundnut",
      "Ijebu Garri",
      "Detty December",
      "Soft Life",
      "Aproko",
      "Wahala",
      "Shege",
      "E Choke",
      "Cruise",
    ]) {
      expect(food).toContain(word);
    }

    const culture = wordsByPack.get("builtin-taboo-culture") ?? [];
    for (const word of [
      "Burna Boy",
      "Wizkid",
      "Davido",
      "Asake",
      "Rema",
      "Fela Kuti",
      "2Baba",
      "D'banj",
      "P-Square",
      "Tiwa Savage",
      "Genevieve Nnaji",
      "Pete Edochie",
      "Nkem Owoh",
      "Funke Akindele",
      "Patience Ozokwor",
      "Aki & Pawpaw",
      "Super Eagles",
      "BBNaija",
      "Zanku",
      "The Wedding Party",
      "Things Fall Apart",
      "Super Story",
      "King Sunny Adé",
      "Tafawa Balewa Square",
      "Naira",
    ]) {
      expect(culture).toContain(word);
    }

    const global = wordsByPack.get("builtin-taboo-global") ?? [];
    expect(global).toHaveLength(44);
    expect(global).toContain("Karaoke");
    expect(global).toContain("Selfie");
    expect(global).toContain("Wi-Fi");
  });

  it("groups built-in packs under the Naija and Global Party editions", () => {
    expect(TABOO_BUILTIN_PACKS.map((p) => p.category)).toEqual([
      "No Talk Am! (Naija)",
      "No Talk Am! (Naija)",
      "No Talk Am! (Naija)",
      "Global Party",
    ]);
  });

  it("looks up built-in packs by id and rejects unknown ids", () => {
    expect(getBuiltinTabooPack("builtin-taboo-lagos")?.title).toBe(
      "Lagos Street & Everyday Naija",
    );
    expect(getBuiltinTabooPack("nope")).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Initial state, teams & turn queue                                       */
/* -------------------------------------------------------------------------- */

describe("createInitialState, teams & turn queue", () => {
  it("auto-balances teams evenly and builds rounds × teams turn queue", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE]);
    expect(initial.phase).toBe("intro");
    expect(initial.currentCard).toBeNull();
    expect(initial.paused).toBe(false);
    expect(initial.currentTeamId).toBeNull();
    expect(initial.currentClueGiverId).toBeNull();

    expect(initial.teams).toHaveLength(2);
    expect(initial.teams.map((t) => t.id)).toEqual([TEAM_PRESETS[0].id, TEAM_PRESETS[1].id]);
    expect(initial.teams.map((t) => t.memberIds)).toEqual([
      ["ada", "cy"],
      ["ben", "dee"],
    ]);
    expect(initial.teams.map((t) => t.score)).toEqual([0, 0]);

    // 2 teams × 2 rounds = 4 turns, interleaved by round.
    expect(initial.turnQueue).toEqual([
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
    ]);
    expect(initial.turnIndex).toBe(0);
    expect(ctx.random).toBeTypeOf("function");
  });

  it("excludes moderating GMs but includes playing GMs as competitors", () => {
    const { initial } = setup([ADA, BEN, CY, DEE, MOD_GM, PLAY_GM]);
    const allMemberIds = initial.teams.flatMap((t) => t.memberIds);
    expect(allMemberIds).not.toContain(MOD_GM.id);
    expect(allMemberIds).toContain(PLAY_GM.id);
    expect(initial.roster.find((p) => p.id === MOD_GM.id)?.competing).toBe(false);
    expect(initial.roster.find((p) => p.id === PLAY_GM.id)?.competing).toBe(true);
    expect(initial.teams.map((t) => t.memberIds.length)).toEqual([3, 2]);
  });

  it("honours explicit team assignments, custom names and balances the rest", () => {
    const { initial } = setup([ADA, BEN, CY, DEE, PLAY_GM], {
      teamAssignments: {
        ben: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
        [PLAY_GM.id]: TEAM_PRESETS[1].id,
      },
      teamNames: ["Red Rascals", "Blue Bandits"],
      roundsPerTeam: 1,
    });
    expect(initial.teams.map((t) => t.name)).toEqual(["Red Rascals", "Blue Bandits"]);
    expect(initial.teams[1]?.memberIds).toEqual(["ben", "dee", PLAY_GM.id]);
    expect(initial.teams[0]?.memberIds).toEqual(["ada", "cy"]);
    expect(initial.turnQueue).toHaveLength(2);
    expect(initial.turnQueue).toEqual([TEAM_PRESETS[0].id, TEAM_PRESETS[1].id]);
  });

  it("caps team count at the number of competing participants and drops empty teams", () => {
    const three = setup([ADA, BEN, CY], { teamCount: 4, roundsPerTeam: 1 });
    expect(three.initial.teams).toHaveLength(3);
    expect(three.initial.teams.map((t) => t.memberIds)).toEqual([["ada"], ["ben"], ["cy"]]);

    const lopsided = setup([ADA, BEN], {
      teamCount: 2,
      teamAssignments: { ada: TEAM_PRESETS[0].id, ben: TEAM_PRESETS[0].id },
      roundsPerTeam: 1,
    });
    expect(lopsided.initial.teams).toHaveLength(1);
    expect(lopsided.initial.teams[0]?.memberIds).toEqual(["ada", "ben"]);
    expect(lopsided.initial.turnQueue).toEqual([TEAM_PRESETS[0].id]);
  });

  it("builds a 3-team queue with rounds interleaved and distinct clue-givers", () => {
    const { initial } = setup([ADA, BEN, CY, DEE, EVE, FIN, MOD_GM], {
      teamCount: 3,
      roundsPerTeam: 2,
    });
    expect(initial.teams).toHaveLength(3);
    expect(initial.teams.map((t) => t.memberIds)).toEqual([
      ["ada", "dee"],
      ["ben", "eve"],
      ["cy", "fin"],
    ]);
    expect(initial.turnQueue).toHaveLength(6);
    expect(initial.turnQueue).toEqual([
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
      TEAM_PRESETS[2].id,
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
      TEAM_PRESETS[2].id,
    ]);
  });

  it("loads all selected pack titles and builds a deterministic shuffled deck", () => {
    const a = setup([ADA, BEN], { packIds: ["builtin-taboo-lagos", "builtin-taboo-global"] });
    expect(a.initial.packTitles).toEqual([
      "Lagos Street & Everyday Naija",
      "Global Party Mix",
    ]);
    expect(a.initial.deck).toHaveLength(88);

    const b1 = setup([ADA, BEN], {}, { random: seededRandom(7) });
    const b2 = setup([ADA, BEN], {}, { random: seededRandom(7) });
    expect(b1.initial.deck.map((c) => c.id)).toEqual(b2.initial.deck.map((c) => c.id));
    expect(b1.initial.deck).toHaveLength(132);
  });

  it("falls back to the first provider pack, then to the first built-in pack", () => {
    const custom = customPack("custom-deck", [
      { word: "Alpha", forbidden: ["One", "Two", "Three"] },
      { word: "Beta", forbidden: ["Four", "Five", "Six"] },
    ]);
    const withProvider = setup([ADA, BEN], { packIds: ["does-not-exist"] }, { packs: [custom] });
    expect(withProvider.initial.packTitles).toEqual(["Pack custom-deck"]);
    expect(withProvider.initial.deck).toHaveLength(2);

    const wrongGame = customPack(
      "wrong-game",
      [{ word: "Alpha", forbidden: ["One", "Two", "Three"] }],
      "charades",
    );
    const mismatched = setup(
      [ADA, BEN],
      { packIds: ["wrong-game"] },
      { packs: [wrongGame] },
    );
    expect(mismatched.initial.packTitles).toEqual([TABOO_BUILTIN_PACKS[0]?.title]);
    expect(mismatched.initial.deck).toHaveLength(44);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Intro phase & GM team management                                        */
/* -------------------------------------------------------------------------- */

describe("Intro phase & GM team management", () => {
  it("allows the GM or the first clue-giver to start; blocks other players", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE]);
    // First team is [ada, cy] so Ada is the first clue-giver.
    expect(act(ctx, initial, actorOf(BEN), { type: "start_game" }).error).toBeTruthy();
    expect(act(ctx, initial, actorOf(CY), { type: "start_game" }).error).toBeTruthy();
    expect(act(ctx, initial, actorOf(DEE), { type: "start_game" }).error).toBeTruthy();

    const byClueGiver = act(ctx, initial, actorOf(ADA), { type: "start_game" });
    expect(byClueGiver.error).toBeUndefined();
    expect(byClueGiver.state.phase).toBe("handoff");
    expect(byClueGiver.state.currentTeamId).toBe(TEAM_PRESETS[0].id);
    expect(byClueGiver.state.currentClueGiverId).toBe("ada");

    const again = act(ctx, byClueGiver.state, actorOf(ADA), { type: "start_game" });
    expect(again.error).toBeTruthy();
    expect(again.state).toBe(byClueGiver.state);

    const gmStart = setup([ADA, BEN, CY, DEE, MOD_GM]);
    const byGm = act(gmStart.ctx, gmStart.initial, actorOf(MOD_GM), { type: "start_game" });
    expect(byGm.error).toBeUndefined();
    expect(byGm.state.phase).toBe("handoff");
  });

  it("refuses to start with no competing players", () => {
    const { ctx, initial } = setup([MOD_GM]);
    expect(initial.teams).toEqual([]);
    const blocked = act(ctx, initial, actorOf(MOD_GM), { type: "start_game" });
    expect(blocked.error).toMatch(/competing player/i);
    expect(blocked.state).toBe(initial);
  });

  it("shuffles teams during intro for GMs only, deterministically with injected RNG", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM]);
    expect(act(ctx, initial, actorOf(ADA), { type: "gm_shuffle_teams" }).error).toBeTruthy();

    const a = setup([ADA, BEN, CY, DEE, MOD_GM], {}, { random: seededRandom(99) });
    const b = setup([ADA, BEN, CY, DEE, MOD_GM], {}, { random: seededRandom(99) });
    const shuffledA = act(a.ctx, a.initial, actorOf(MOD_GM), { type: "gm_shuffle_teams" });
    const shuffledB = act(b.ctx, b.initial, actorOf(MOD_GM), { type: "gm_shuffle_teams" });
    expect(shuffledA.error).toBeUndefined();
    expect(shuffledA.state.teams.map((t) => t.memberIds)).toEqual(
      shuffledB.state.teams.map((t) => t.memberIds),
    );

    const members = shuffledA.state.teams.flatMap((t) => t.memberIds);
    expect(members.sort()).toEqual(["ada", "ben", "cy", "dee"]);
    expect(shuffledA.state.teams.map((t) => t.memberIds.length)).toEqual([2, 2]);
    expect(shuffledA.state.teams.map((t) => t.name)).toEqual([
      "Terracotta Foxes",
      "Sage Owls",
    ]);
    expect(shuffledA.state.turnQueue).toHaveLength(4);
    expect(shuffledA.state.currentTeamId).toBeNull();

    const { ctx: c2, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    expect(act(c2, handoff, actorOf(MOD_GM), { type: "gm_shuffle_teams" }).error).toBeTruthy();
  });

  it("lets GMs move players between teams during intro and drops emptied teams", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM]);
    expect(
      act(ctx, initial, actorOf(ADA), {
        type: "gm_assign_team",
        participantId: "ada",
        teamId: TEAM_PRESETS[1].id,
      }).error,
    ).toBeTruthy();
    expect(
      act(ctx, initial, actorOf(MOD_GM), {
        type: "gm_assign_team",
        participantId: "ghost",
        teamId: TEAM_PRESETS[1].id,
      }).error,
    ).toBeTruthy();
    expect(
      act(ctx, initial, actorOf(MOD_GM), {
        type: "gm_assign_team",
        participantId: "ada",
        teamId: "nope",
      }).error,
    ).toBeTruthy();
    expect(
      act(ctx, initial, actorOf(MOD_GM), {
        type: "gm_assign_team",
        participantId: MOD_GM.id,
        teamId: TEAM_PRESETS[1].id,
      }).error,
    ).toBeTruthy();

    const oneMoved = act(ctx, initial, actorOf(MOD_GM), {
      type: "gm_assign_team",
      participantId: "ada",
      teamId: TEAM_PRESETS[1].id,
    });
    expect(oneMoved.error).toBeUndefined();
    expect(oneMoved.state.teams[0]?.memberIds).toEqual(["cy"]);
    expect(oneMoved.state.teams[1]?.memberIds).toEqual(["ben", "dee", "ada"]);

    const emptied = act(ctx, oneMoved.state, actorOf(MOD_GM), {
      type: "gm_assign_team",
      participantId: "cy",
      teamId: TEAM_PRESETS[1].id,
    });
    expect(emptied.error).toBeUndefined();
    expect(emptied.state.teams).toHaveLength(1);
    expect(emptied.state.teams[0]?.memberIds).toEqual(["ben", "dee", "ada", "cy"]);
    expect(emptied.state.turnQueue).toHaveLength(2);
    expect(emptied.state.turnQueue.every((id) => id === TEAM_PRESETS[1].id)).toBe(true);

    // Team changes are locked once the game starts.
    const started = act(ctx, emptied.state, actorOf(MOD_GM), { type: "start_game" });
    expect(started.state.phase).toBe("handoff");
    expect(
      act(ctx, started.state, actorOf(MOD_GM), {
        type: "gm_assign_team",
        participantId: "ada",
        teamId: TEAM_PRESETS[0].id,
      }).error,
    ).toBeTruthy();
  });

  it("rejects start_turn outside handoff", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM]);
    expect(act(ctx, initial, actorOf(MOD_GM), { type: "start_turn" }).error).toBeTruthy();
  });

  it("shows the upcoming clue-giver, team color and no card during handoff", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    expect(handoff.currentCard).toBeNull();
    const stageView = viewOf(handoff, STAGE_VIEWER);
    expect(stageView.phase).toBe("handoff");
    expect(stageView.activeClueGiver).toMatchObject({
      id: "ada",
      nickname: "Ada",
      teamId: TEAM_PRESETS[0].id,
      teamName: "Terracotta Foxes",
      teamColor: TEAM_PRESETS[0].hex,
    });
    expect(stageView.currentTeamName).toBe("Terracotta Foxes");
    expect(stageView.currentTeamColor).toBe(TEAM_PRESETS[0].hex);
    expect(stageView.currentCard).toBeNull();
    expect(stageView.canStartTurn).toBe(false);

    expect(viewOf(handoff, viewerOf(ADA)).canStartTurn).toBe(true);
    expect(viewOf(handoff, viewerOf(ADA)).viewerRole).toBe("clue_giver");
    expect(viewOf(handoff, viewerOf(BEN)).viewerRole).toBe("buzzer_police");
    expect(viewOf(handoff, viewerOf(CY)).viewerRole).toBe("guesser");
    expect(viewOf(handoff, viewerOf(MOD_GM)).viewerRole).toBe("moderator");
    expect(viewOf(handoff, viewerOf(MOD_GM)).canStartTurn).toBe(true);

    // Even the clue-giver & moderator never see a card before the turn starts.
    expect(viewOf(handoff, viewerOf(ADA)).currentCard).toBeNull();
    expect(viewOf(handoff, viewerOf(MOD_GM)).currentCard).toBeNull();
    void ctx;
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Handoff -> turn start & timer                                           */
/* -------------------------------------------------------------------------- */

describe("Starting a turn & timer", () => {
  it("starts a turn with a private card, scheduled timer and turn_start cue", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const result = act(ctx, handoff, actorOf(ADA), { type: "start_turn" });
    expect(result.error).toBeUndefined();
    const state = result.state;
    expect(state.phase).toBe("turn");
    expect(state.currentCard).not.toBeNull();
    expect(state.paused).toBe(false);
    expect(state.lastBuzz).toBeNull();
    expect(state.turnStartScores).toEqual({
      [TEAM_PRESETS[0].id]: 0,
      [TEAM_PRESETS[1].id]: 0,
    });
    expect(result.effects).toEqual([
      {
        type: "schedule_timer",
        timerId: TABOO_TURN_TIMER_ID,
        durationMs: 60000,
        label: "Turn timer",
      },
      { type: "cue_sound", cue: "turn_start" },
    ]);
    // Original handoff untouched.
    expect(handoff.phase).toBe("handoff");
    expect(handoff.currentCard).toBeNull();
  });

  it("maps config.turnSeconds onto timer duration", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], { turnSeconds: 90 });
    const result = act(ctx, handoff, actorOf(MOD_GM), { type: "start_turn" });
    const timerEffect = result.effects?.find((e) => e.type === "schedule_timer");
    expect(timerEffect).toEqual({
      type: "schedule_timer",
      timerId: TABOO_TURN_TIMER_ID,
      durationMs: 90000,
      label: "Turn timer",
    });
  });

  it("allows only the clue-giver or a GM to start the turn", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    expect(act(ctx, handoff, actorOf(BEN), { type: "start_turn" }).error).toBeTruthy();
    expect(act(ctx, handoff, actorOf(CY), { type: "start_turn" }).error).toBeTruthy();

    // Playing GM can start for the clue-giver too.
    const withPlay = startGame([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM]);
    const byPlayGm = act(withPlay.ctx, withPlay.handoff, actorOf(PLAY_GM), { type: "start_turn" });
    expect(byPlayGm.error).toBeUndefined();
    expect(byPlayGm.state.phase).toBe("turn");

    const turn = beginTurn(ctx, handoff).state;
    expect(act(ctx, turn, actorOf(MOD_GM), { type: "start_turn" }).error).toBeTruthy();
  });

  it("ignores stale expectedPhase across start_game, start_turn, end_turn and next_turn", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM]);
    expect(initial.phase).toBe("intro");

    // A stale start_game carrying a later phase is a safe no-op.
    const staleStart = act(ctx, initial, actorOf(MOD_GM), {
      type: "start_game",
      expectedPhase: "handoff",
    });
    expect(staleStart.error).toBeUndefined();
    expect(staleStart.state).toBe(initial);
    expect(staleStart.state.phase).toBe("intro");

    // Matching phase starts the game into handoff.
    const handoff = noError(
      act(ctx, initial, actorOf(MOD_GM), { type: "start_game", expectedPhase: "intro" }),
    );
    expect(handoff.phase).toBe("handoff");

    // A double-tap still carrying "intro" cannot start a turn from handoff.
    const doubleTap = act(ctx, handoff, actorOf(MOD_GM), {
      type: "start_turn",
      expectedPhase: "intro",
    });
    expect(doubleTap.error).toBeUndefined();
    expect(doubleTap.state).toBe(handoff);
    expect(doubleTap.state.phase).toBe("handoff");

    // Matching phase starts the turn.
    const turn = noError(
      act(ctx, handoff, actorOf(MOD_GM), { type: "start_turn", expectedPhase: "handoff" }),
    );
    expect(turn.phase).toBe("turn");

    // Stale end_turn (a leftover handoff tap) is ignored.
    const staleEnd = act(ctx, turn, actorOf(MOD_GM), {
      type: "end_turn",
      expectedPhase: "handoff",
    });
    expect(staleEnd.error).toBeUndefined();
    expect(staleEnd.state).toBe(turn);
    expect(staleEnd.state.phase).toBe("turn");

    const summary = noError(
      act(ctx, turn, actorOf(MOD_GM), { type: "end_turn", expectedPhase: "turn" }),
    );
    expect(summary.phase).toBe("turn_summary");

    // Stale next_turn arriving after the turn already ended cannot skip the recap.
    const staleNext = act(ctx, summary, actorOf(MOD_GM), {
      type: "next_turn",
      expectedPhase: "turn",
    });
    expect(staleNext.error).toBeUndefined();
    expect(staleNext.state).toBe(summary);
    expect(staleNext.state.phase).toBe("turn_summary");

    const next = noError(
      act(ctx, summary, actorOf(MOD_GM), { type: "next_turn", expectedPhase: "turn_summary" }),
    );
    expect(next.phase).toBe("handoff");
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Turn actions: Got It, Taboo buzz & Pass                                 */
/* -------------------------------------------------------------------------- */

describe("Turn actions: Got It, Taboo buzz & Pass", () => {
  function activeGame(
    extra: readonly GameParticipant[] = [MOD_GM],
    configPartial: Partial<TabooConfig> = {},
  ) {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, ...extra], configPartial);
    const turn = beginTurn(ctx, handoff).state;
    return { ctx, turn };
  }

  it("awards +1 and draws the next card on got_it by the clue-giver", () => {
    const { ctx, turn } = activeGame();
    const firstCard = turn.currentCard;
    expect(firstCard).not.toBeNull();

    const result = act(ctx, turn, actorOf(ADA), { type: "got_it" });
    expect(result.error).toBeUndefined();
    expect(result.effects).toEqual([{ type: "cue_sound", cue: "correct" }]);
    const next = noError(result);
    expect(next.teams[0]?.score).toBe(1);
    expect(next.teams[0]?.lastTurnDelta).toBe(1);
    expect(next.totalGotIt).toBe(1);
    expect(next.turnHistory).toHaveLength(1);
    expect(next.turnHistory[0]).toMatchObject({
      cardId: firstCard?.id,
      word: firstCard?.word,
      outcome: "got_it",
      pointsDelta: 1,
    });
    expect(next.currentCard?.id).not.toBe(firstCard?.id);
    expect(result.effects?.some((e) => e.type === "schedule_timer")).toBe(false);
    // original state untouched
    expect(turn.teams[0]?.score).toBe(0);
  });

  it("allows moderating GM overrides for got_it, and blocks guessers / buzzer police / playing GMs", () => {
    const { ctx, turn } = activeGame([PLAY_GM, MOD_GM]);
    // Players: ADA, BEN, CY, DEE, PLAY_GM, MOD_GM -> teams [ada, cy, play], [ben, dee]
    expect(turn.teams[0]?.memberIds).toContain(PLAY_GM.id);

    expect(act(ctx, turn, actorOf(CY), { type: "got_it" }).error).toBeTruthy();
    expect(act(ctx, turn, actorOf(BEN), { type: "got_it" }).error).toBeTruthy();
    expect(act(ctx, turn, actorOf(PLAY_GM), { type: "got_it" }).error).toBeTruthy();

    const byMod = act(ctx, turn, actorOf(MOD_GM), { type: "got_it" });
    expect(byMod.error).toBeUndefined();
    expect(byMod.state.teams[0]?.score).toBe(1);

    // Moderating GM acts on the active team regardless of team membership.
    const byClueGiver = act(ctx, byMod.state, actorOf(ADA), { type: "got_it" });
    expect(byClueGiver.error).toBeUndefined();
    expect(byClueGiver.state.teams[0]?.score).toBe(2);
  });

  it("buzzes TABOO for the opposing team, applies -penalty, records buzzer, toast + buzz cue and draws next", () => {
    const { ctx, turn } = activeGame();
    const firstCard = turn.currentCard;
    expect(firstCard).not.toBeNull();

    const result = act(ctx, turn, actorOf(BEN), { type: "buzz_taboo" });
    expect(result.error).toBeUndefined();
    expect(result.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
    expect(result.effects?.some((e) => e.type === "toast")).toBe(true);
    const next = noError(result);
    // Team score is floored at 0.
    expect(next.teams[0]?.score).toBe(0);
    expect(next.totalTaboo).toBe(1);
    expect(next.buzzCounts["ben"]).toBe(1);
    expect(next.lastBuzz).toEqual({
      buzzerId: "ben",
      buzzerName: "Ben",
      at: ctx.now,
    });
    expect(next.turnHistory).toHaveLength(1);
    expect(next.turnHistory[0]).toMatchObject({
      cardId: firstCard?.id,
      outcome: "taboo",
      buzzedByParticipantId: "ben",
      buzzedByName: "Ben",
      pointsDelta: 0,
    });
    expect(next.currentCard?.id).not.toBe(firstCard?.id);
  });

  it("deducts from a positive score on buzz", () => {
    const { ctx, turn } = activeGame();
    let current = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "got_it" }));
    expect(current.teams[0]?.score).toBe(2);

    const buzzed = noError(act(ctx, current, actorOf(BEN), { type: "buzz_taboo" }));
    expect(buzzed.teams[0]?.score).toBe(1);
    expect(buzzed.teams[0]?.lastTurnDelta).toBe(1);
    expect(buzzed.turnHistory.at(-1)).toMatchObject({
      outcome: "taboo",
      buzzedByName: "Ben",
      pointsDelta: -1,
    });
  });

  it("honours tabooPenalty = 0 (no score loss but still buzzes the card)", () => {
    const { ctx, turn } = activeGame([MOD_GM], { tabooPenalty: 0 });
    let current = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    const beforeId = current.currentCard?.id;
    current = noError(act(ctx, current, actorOf(BEN), { type: "buzz_taboo" }));
    expect(current.teams[0]?.score).toBe(1);
    expect(current.turnHistory.at(-1)).toMatchObject({
      outcome: "taboo",
      pointsDelta: 0,
      buzzedByName: "Ben",
    });
    expect(current.currentCard?.id).not.toBe(beforeId);
  });

  it("lets any player on any non-active team buzz, and blocks the active team + clue-giver", () => {
    const { ctx, turn } = activeGame([MOD_GM]);
    expect(act(ctx, turn, actorOf(ADA), { type: "buzz_taboo" }).error).toMatch(/opposing team/i);
    expect(act(ctx, turn, actorOf(CY), { type: "buzz_taboo" }).error).toMatch(/opposing team/i);
    expect(act(ctx, turn, actorOf(DEE), { type: "buzz_taboo" }).error).toBeUndefined();

    // 3 teams: everyone on the other two squads is Buzzer Police.
    const { ctx: c3, handoff: h3 } = startGame([ADA, BEN, CY, DEE, EVE, FIN, MOD_GM], {
      teamCount: 3,
      roundsPerTeam: 1,
    });
    const turn3 = beginTurn(c3, h3).state;
    expect(viewOf(turn3, viewerOf(BEN)).viewerRole).toBe("buzzer_police");
    expect(viewOf(turn3, viewerOf(CY)).viewerRole).toBe("buzzer_police");
    expect(viewOf(turn3, viewerOf(DEE)).viewerRole).toBe("guesser");
    const buzzByTeam3 = act(c3, turn3, actorOf(CY), { type: "buzz_taboo" });
    expect(buzzByTeam3.error).toBeUndefined();
    expect(buzzByTeam3.state.turnHistory[0]?.buzzedByName).toBe("Cy");
  });

  it("allows moderating GMs to buzz and blocks non-competing non-GMs", () => {
    const { ctx, turn } = activeGame();
    const byMod = act(ctx, turn, actorOf(MOD_GM), { type: "buzz_taboo" });
    expect(byMod.error).toBeUndefined();
    expect(byMod.state.turnHistory[0]).toMatchObject({
      outcome: "taboo",
      buzzedByParticipantId: MOD_GM.id,
      buzzedByName: "Mod",
    });

    const ghost = act(ctx, turn, { participantId: "ghost", isGm: false, gmMode: "playing" }, {
      type: "buzz_taboo",
    });
    expect(ghost.error).toBeTruthy();
  });

  it("lets a playing GM on the opposing team buzz, but not when playing on the active team", () => {
    // Default: playing GM balanced into team 0 (active team) -> guesser, cannot buzz.
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;
    expect(viewOf(turn, viewerOf(PLAY_GM)).viewerRole).toBe("guesser");
    expect(act(ctx, turn, actorOf(PLAY_GM), { type: "buzz_taboo" }).error).toBeTruthy();

    // Assign playing GM to team 1 (opposing) -> buzzer police, can buzz.
    const assigned = startGame([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM], {
      teamAssignments: { [PLAY_GM.id]: TEAM_PRESETS[1].id },
    });
    const turn2 = beginTurn(assigned.ctx, assigned.handoff).state;
    expect(viewOf(turn2, viewerOf(PLAY_GM)).viewerRole).toBe("buzzer_police");
    expect(viewOf(turn2, viewerOf(PLAY_GM)).currentCard).not.toBeNull();
    const buzz = act(assigned.ctx, turn2, actorOf(PLAY_GM), { type: "buzz_taboo" });
    expect(buzz.error).toBeUndefined();
    expect(buzz.state.turnHistory[0]?.buzzedByName).toBe("PlayGM");
  });

  it("enforces the pass limit (including 0 and unlimited -1)", () => {
    const { ctx, turn } = activeGame([MOD_GM], { passLimit: 2 });
    let current = turn;
    const firstId = current.currentCard?.id;
    const pass1 = act(ctx, current, actorOf(ADA), { type: "pass" });
    expect(pass1.error).toBeUndefined();
    expect(pass1.effects).toEqual([{ type: "cue_sound", cue: "skip" }]);
    current = pass1.state;
    expect(current.totalPassed).toBe(1);
    expect(current.turnHistory[0]).toMatchObject({
      cardId: firstId,
      outcome: "passed",
      pointsDelta: 0,
    });
    expect(current.currentCard?.id).not.toBe(firstId);

    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "pass" }));
    expect(current.totalPassed).toBe(2);
    const over = act(ctx, current, actorOf(ADA), { type: "pass" });
    expect(over.error).toMatch(/No passes remaining/i);
    expect(over.state).toBe(current);
    expect(viewOf(current, viewerOf(ADA)).passesRemaining).toBe(0);
    expect(viewOf(current, viewerOf(ADA)).canPass).toBe(false);

    // 0 passes blocks immediately.
    const zero = activeGame([MOD_GM], { passLimit: 0 });
    expect(act(zero.ctx, zero.turn, actorOf(ADA), { type: "pass" }).error).toMatch(
      /No passes remaining/i,
    );

    // -1 means unlimited.
    const unlimited = activeGame([MOD_GM], { passLimit: -1 });
    let u = unlimited.turn;
    for (let i = 0; i < 8; i += 1) {
      u = noError(act(unlimited.ctx, u, actorOf(ADA), { type: "pass" }));
    }
    expect(u.totalPassed).toBe(8);
    expect(viewOf(u, viewerOf(ADA)).passesRemaining).toBeNull();
    expect(viewOf(u, viewerOf(ADA)).passesUsed).toBe(8);
    expect(viewOf(u, viewerOf(ADA)).canPass).toBe(true);
  });

  it("blocks got_it, buzz and pass while paused; GM pause/resume effects are emitted", () => {
    const { ctx, turn } = activeGame();
    expect(act(ctx, turn, actorOf(ADA), { type: "pause_timer" }).error).toBeTruthy();
    expect(act(ctx, turn, actorOf(MOD_GM), { type: "resume_timer" }).error).toBeTruthy();

    const paused = act(ctx, turn, actorOf(MOD_GM), { type: "pause_timer" });
    expect(paused.error).toBeUndefined();
    expect(paused.state.paused).toBe(true);
    expect(paused.effects).toEqual([{ type: "pause_timer", timerId: TABOO_TURN_TIMER_ID }]);

    expect(act(ctx, paused.state, actorOf(ADA), { type: "got_it" }).error).toBeTruthy();
    expect(act(ctx, paused.state, actorOf(BEN), { type: "buzz_taboo" }).error).toBeTruthy();
    expect(act(ctx, paused.state, actorOf(ADA), { type: "pass" }).error).toBeTruthy();
    expect(act(ctx, paused.state, actorOf(MOD_GM), { type: "pause_timer" }).error).toBeTruthy();
    expect(handleTimer(paused.state, TABOO_TURN_TIMER_ID).state).toBe(paused.state);

    const view = viewOf(paused.state, viewerOf(MOD_GM));
    expect(view.canAwardGotIt).toBe(false);
    expect(view.canPass).toBe(false);
    expect(view.canBuzzTaboo).toBe(false);

    const resumed = act(ctx, paused.state, actorOf(MOD_GM), { type: "resume_timer" });
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.paused).toBe(false);
    expect(resumed.effects).toEqual([{ type: "resume_timer", timerId: TABOO_TURN_TIMER_ID }]);
    expect(act(ctx, resumed.state, actorOf(ADA), { type: "got_it" }).error).toBeUndefined();
  });

  it("never redraws the just-resolved card immediately when the deck cycles", () => {
    const mini = customPack(
      "mini",
      [
        { word: "One", forbidden: ["Uno", "Eins", "Un", "一"] },
        { word: "Two", forbidden: ["Dos", "Zwei", "Deux", "二"] },
        { word: "Three", forbidden: ["Tres", "Drei", "Trois", "三"] },
      ],
      "taboo",
    );
    const { ctx, handoff } = startGame(
      [ADA, BEN, CY, DEE, MOD_GM],
      { packIds: ["mini"], roundsPerTeam: 1 },
      { packs: [mini], random: seededRandom(11) },
    );
    let current = beginTurn(ctx, handoff).state;
    const seen: string[] = [];
    let previousId: string | undefined;
    for (let i = 0; i < 12; i += 1) {
      const active = current.currentCard;
      expect(active).not.toBeNull();
      if (!active) break;
      expect(active.id).not.toBe(previousId);
      expect(active.id.startsWith("mini-")).toBe(true);
      seen.push(active.id);
      previousId = active.id;
      current = noError(act(ctx, current, actorOf(ADA), { type: "got_it" }));
    }
    expect(seen).toHaveLength(12);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Timer expiry, pause, end turn, next turn & end game                     */
/* -------------------------------------------------------------------------- */

describe("Turn end, rotation & game finish", () => {
  it("ends the turn on timer expiry with buzz cue and clears the active card", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    let current = beginTurn(ctx, handoff).state;
    current = noError(act(ctx, current, actorOf(ADA), { type: "got_it" }));
    const unresolvedId = current.currentCard?.id;

    const expired = handleTimer(current, TABOO_TURN_TIMER_ID);
    expect(expired.state.phase).toBe("turn_summary");
    expect(expired.state.currentCard).toBeNull();
    expect(expired.state.paused).toBe(false);
    expect(expired.effects).toContainEqual({
      type: "clear_timer",
      timerId: TABOO_TURN_TIMER_ID,
    });
    expect(expired.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
    expect(expired.state.previousRanks).toEqual({
      [TEAM_PRESETS[0].id]: 1,
      [TEAM_PRESETS[1].id]: 1,
    });
    // Unresolved card returned to discard pile.
    expect(expired.state.discard.some((card) => card.id === unresolvedId)).toBe(true);

    // Unknown timer and non-turn timers are ignored.
    expect(handleTimer(current, "other").state).toBe(current);
    expect(handleTimer(expired.state, TABOO_TURN_TIMER_ID).state).toBe(expired.state);
  });

  it("ends a turn via GM end_turn, blocks non-GMs and wrong phases", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;
    expect(act(ctx, turn, actorOf(ADA), { type: "end_turn" }).error).toBeTruthy();

    const ended = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" });
    expect(ended.error).toBeUndefined();
    expect(ended.state.phase).toBe("turn_summary");
    expect(ended.state.currentCard).toBeNull();
    expect(ended.effects).toEqual([
      { type: "clear_timer", timerId: TABOO_TURN_TIMER_ID },
      { type: "cue_sound", cue: "buzz" },
    ]);
    expect(act(ctx, ended.state, actorOf(MOD_GM), { type: "end_turn" }).error).toBeTruthy();
    expect(act(ctx, handoff, actorOf(MOD_GM), { type: "end_turn" }).error).toBeTruthy();
  });

  it("rotates teams and clue-givers through rounds, then finishes on final_podium", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    expect(handoff.currentTeamId).toBe(TEAM_PRESETS[0].id);
    expect(handoff.currentClueGiverId).toBe("ada");
    expect(act(ctx, handoff, actorOf(ADA), { type: "next_turn" }).error).toBeTruthy();

    // Turn 1: team 0 — Ada
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    let summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;
    expect(act(ctx, summary, actorOf(BEN), { type: "next_turn" }).error).toBeTruthy();

    // Turn 2: team 1 — Ben
    let next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    expect(next.phase).toBe("handoff");
    expect(next.turnIndex).toBe(1);
    expect(next.currentTeamId).toBe(TEAM_PRESETS[1].id);
    expect(next.currentClueGiverId).toBe("ben");
    turn = beginTurn(ctx, next).state;
    summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;

    // Turn 3: team 0 — Cy (rotation)
    next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    expect(next.turnIndex).toBe(2);
    expect(next.currentTeamId).toBe(TEAM_PRESETS[0].id);
    expect(next.currentClueGiverId).toBe("cy");
    turn = beginTurn(ctx, next).state;
    summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;

    // Turn 4: team 1 — Dee (rotation)
    next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    expect(next.turnIndex).toBe(3);
    expect(next.currentTeamId).toBe(TEAM_PRESETS[1].id);
    expect(next.currentClueGiverId).toBe("dee");
    turn = beginTurn(ctx, next).state;
    summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;

    const finished = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.error).toBeUndefined();
    expect(finished.state.phase).toBe("final_podium");
    expect(isFinished(finished.state)).toBe(true);
    expect(finished.effects?.some((e) => e.type === "commit_result")).toBe(true);
    expect(finished.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });

    const repeat = act(ctx, finished.state, actorOf(MOD_GM), { type: "next_turn" });
    expect(repeat.error).toBeTruthy();
    expect(repeat.effects).toBeUndefined();

    const view = viewOf(finished.state, STAGE_VIEWER);
    expect(view.phase).toBe("final_podium");
    expect(view.currentCard).toBeNull();
    expect(view.activeClueGiver).toBeNull();
    expect(view.podium).not.toBeNull();
  });

  it("ends the game early from intro or mid-turn with a single commit_result", () => {
    const intro = setup([ADA, BEN, CY, DEE, MOD_GM]);
    expect(act(intro.ctx, intro.initial, actorOf(ADA), { type: "end_game" }).error).toBeTruthy();

    const endedIntro = act(intro.ctx, intro.initial, actorOf(MOD_GM), { type: "end_game" });
    expect(endedIntro.error).toBeUndefined();
    expect(endedIntro.state.phase).toBe("final_podium");
    expect(endedIntro.state.committed).toBe(true);
    expect(endedIntro.effects?.filter((e) => e.type === "commit_result")).toHaveLength(1);
    expect(endedIntro.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });
    const again = act(intro.ctx, endedIntro.state, actorOf(MOD_GM), { type: "end_game" });
    expect(again.error).toBeTruthy();
    expect(again.effects).toBeUndefined();

    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;
    const endedMid = act(ctx, turn, actorOf(MOD_GM), { type: "end_game" });
    expect(endedMid.error).toBeUndefined();
    expect(endedMid.state.phase).toBe("final_podium");
    expect(endedMid.effects).toContainEqual({
      type: "clear_timer",
      timerId: TABOO_TURN_TIMER_ID,
    });
    expect(endedMid.effects?.filter((e) => e.type === "commit_result")).toHaveLength(1);
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Secret projection invariants                                            */
/* -------------------------------------------------------------------------- */

describe("Secret projection invariants (projectState)", () => {
  function sixPlayerGame() {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM], {
      packIds: ["synth"],
    }, { packs: [SYNTH_PACK] });
    // Teams: team 0 = [ada, cy, play_gm], team 1 = [ben, dee]
    const turn = beginTurn(ctx, handoff).state;
    return { ctx, handoff, turn };
  }

  it("never exposes a card during intro or handoff to anyone", () => {
    const { initial, ctx } = setup([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM]);
    const viewers = [
      viewerOf(ADA),
      viewerOf(BEN),
      viewerOf(CY),
      viewerOf(DEE),
      viewerOf(PLAY_GM),
      viewerOf(MOD_GM),
      STAGE_VIEWER,
    ];
    for (const viewer of viewers) {
      const introView = viewOf(initial, viewer);
      expect(introView.phase).toBe("intro");
      expect(introView.currentCard).toBeNull();
      expect(introView.turnHistory).toEqual([]);
    }
    const handoff = noError(act(ctx, initial, actorOf(MOD_GM), { type: "start_game" }));
    for (const viewer of viewers) {
      const handoffView = viewOf(handoff, viewer);
      expect(handoffView.phase).toBe("handoff");
      expect(handoffView.currentCard).toBeNull();
      expect(handoffView.turnHistory).toEqual([]);
    }
  });

  it("reveals the card only to clue-giver, opposing buzzer police and moderating GM during turn", () => {
    const { turn } = sixPlayerGame();
    const card = turn.currentCard;
    expect(card).not.toBeNull();
    if (!card) throw new Error("missing card");

    // Clue-giver sees the full card.
    const clueView = viewOf(turn, viewerOf(ADA));
    expect(clueView.viewerRole).toBe("clue_giver");
    expect(clueView.isCurrentClueGiver).toBe(true);
    expect(clueView.currentCard).toEqual({
      id: card.id,
      word: card.word,
      forbidden: card.forbidden,
      category: card.category,
      difficulty: card.difficulty,
    });
    expect(clueView.canAwardGotIt).toBe(true);
    expect(clueView.canPass).toBe(true);
    expect(clueView.canBuzzTaboo).toBe(false);

    // Opposing team (Buzzer Police) also see the full card for policing.
    for (const buzzer of [BEN, DEE]) {
      const buzzerView = viewOf(turn, viewerOf(buzzer));
      expect(buzzerView.viewerRole).toBe("buzzer_police");
      expect(buzzerView.currentCard?.word).toBe(card.word);
      expect(buzzerView.currentCard?.forbidden).toEqual(card.forbidden);
      expect(buzzerView.canBuzzTaboo).toBe(true);
      expect(buzzerView.canAwardGotIt).toBe(false);
      expect(buzzerView.canPass).toBe(false);
      expect(buzzerView.canStartTurn).toBe(false);
    }

    // Moderating GM sees the card and gets all override flags.
    const modView = viewOf(turn, viewerOf(MOD_GM));
    expect(modView.viewerRole).toBe("moderator");
    expect(modView.currentCard?.word).toBe(card.word);
    expect(modView.canAwardGotIt).toBe(true);
    expect(modView.canPass).toBe(true);
    expect(modView.canBuzzTaboo).toBe(true);

    // Own teammates (guessers) and a playing GM on the active team never see it.
    for (const viewer of [viewerOf(CY), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(turn, viewer);
      expect(view.currentCard).toBeNull();
      expect(view.canAwardGotIt).toBe(false);
      expect(view.canPass).toBe(false);
      expect(view.canBuzzTaboo).toBe(false);
      if (viewer.kind === "stage") {
        expect(view.viewerRole).toBe("stage");
      } else if (viewer.participantId === PLAY_GM.id) {
        expect(view.viewerRole).toBe("guesser");
        expect(view.canActAsGm).toBe(true);
        expect(view.isModerating).toBe(false);
      } else {
        expect(view.viewerRole).toBe("guesser");
      }
      // Nothing in the serialized view leaks the word, forbidden list or category.
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain(card.word);
      expect(serialized).not.toContain(card.category);
      for (const forbidden of card.forbidden) {
        expect(serialized).not.toContain(forbidden);
      }
    }
  });

  it("keeps the secret strictly hidden from stage & guessers across buzz, got_it and card changes", () => {
    const { ctx, turn } = sixPlayerGame();
    const firstCard = turn.currentCard;
    if (!firstCard) throw new Error("missing card");
    let current = turn;

    // Clue-giver scores twice; buzzer police buzzes once.
    current = noError(act(ctx, current, actorOf(ADA), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "got_it" }));
    const buzzed = act(ctx, current, actorOf(BEN), { type: "buzz_taboo" });
    expect(buzzed.error).toBeUndefined();
    current = buzzed.state;
    const secondCard = current.currentCard;
    if (!secondCard) throw new Error("missing card after buzz");

    // Counts and last buzz are safe for everyone.
    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(CY), viewerOf(PLAY_GM), viewerOf(MOD_GM), STAGE_VIEWER]) {
      const view = viewOf(current, viewer);
      expect(view.turnGotItCount).toBe(2);
      expect(view.turnTabooCount).toBe(1);
      expect(view.turnPassedCount).toBe(0);
      expect(view.lastBuzz).toEqual({ buzzerId: "ben", buzzerName: "Ben", at: ctx.now });
    }

    // Unauthorized viewers never see the active card, history words or forbidden lists.
    for (const viewer of [viewerOf(CY), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(current, viewer);
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain(secondCard.word);
      expect(serialized).not.toContain(firstCard.word);
      for (const forbidden of secondCard.forbidden) {
        expect(serialized).not.toContain(forbidden);
      }
      for (const forbidden of firstCard.forbidden) {
        expect(serialized).not.toContain(forbidden);
      }
    }

    // Turn history is private during turn: only clue-giver + moderator see records.
    expect(viewOf(current, viewerOf(ADA)).turnHistory).toHaveLength(3);
    expect(viewOf(current, viewerOf(MOD_GM)).turnHistory).toHaveLength(3);
    expect(viewOf(current, viewerOf(BEN)).turnHistory).toEqual([]);
    expect(viewOf(current, viewerOf(DEE)).turnHistory).toEqual([]);
    expect(viewOf(current, viewerOf(CY)).turnHistory).toEqual([]);
    expect(viewOf(current, viewerOf(PLAY_GM)).turnHistory).toEqual([]);
    expect(viewOf(current, STAGE_VIEWER).turnHistory).toEqual([]);

    // Stage view remains cardless even while the card changes.
    const stageView = viewOf(current, STAGE_VIEWER);
    expect(stageView.currentCard).toBeNull();
    expect(stageView.activeClueGiver?.id).toBe("ada");
    expect(stageView.teams).toHaveLength(2);
  });

  it("makes the full recap public only in turn_summary", () => {
    const { ctx, turn } = sixPlayerGame();
    let current = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "pass" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "buzz_taboo" }));
    // Pass was allowed because default passLimit = 3.
    const summary = act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }).state;

    for (const viewer of [
      viewerOf(ADA),
      viewerOf(BEN),
      viewerOf(CY),
      viewerOf(DEE),
      viewerOf(PLAY_GM),
      viewerOf(MOD_GM),
      STAGE_VIEWER,
    ]) {
      const view = viewOf(summary, viewer);
      expect(view.phase).toBe("turn_summary");
      expect(view.currentCard).toBeNull();
      expect(view.turnHistory).toHaveLength(3);
      expect(view.turnHistory.map((r) => r.outcome)).toEqual(["got_it", "passed", "taboo"]);
      expect(view.turnHistory[2]).toMatchObject({
        outcome: "taboo",
        buzzedByName: "Ben",
      });
      expect(view.turnGotItCount).toBe(1);
      expect(view.turnPassedCount).toBe(1);
      expect(view.turnTabooCount).toBe(1);
    }
  });

  it("strictly obeys team roles for playing GMs (clue-giver, guesser, buzzer police)", () => {
    // Playing GM as clue-giver: first competing player in team 0.
    const gmClueGiver = startGame([PLAY_GM, BEN, ADA, CY, MOD_GM], {
      packIds: ["synth"],
    }, { packs: [SYNTH_PACK] });
    const turnGmClue = beginTurn(gmClueGiver.ctx, gmClueGiver.handoff).state;
    // Teams: [play_gm, ada], [ben, cy] — PlayGM gives clues, Ada is the teammate guesser.
    expect(turnGmClue.currentClueGiverId).toBe(PLAY_GM.id);
    const gmClueView = viewOf(turnGmClue, viewerOf(PLAY_GM));
    expect(gmClueView.viewerRole).toBe("clue_giver");
    expect(gmClueView.currentCard).not.toBeNull();
    expect(gmClueView.canAwardGotIt).toBe(true);
    expect(gmClueView.canPass).toBe(true);
    expect(gmClueView.canBuzzTaboo).toBe(false);
    expect(act(gmClueGiver.ctx, turnGmClue, actorOf(PLAY_GM), { type: "got_it" }).error).toBeUndefined();
    // Teammate Ada is a guesser and never sees the card; Ben (opposing) polices it.
    expect(viewOf(turnGmClue, viewerOf(ADA)).viewerRole).toBe("guesser");
    expect(viewOf(turnGmClue, viewerOf(ADA)).currentCard).toBeNull();
    expect(viewOf(turnGmClue, viewerOf(BEN)).viewerRole).toBe("buzzer_police");
    expect(viewOf(turnGmClue, viewerOf(BEN)).currentCard).not.toBeNull();

    // Playing GM as guesser on the active team: no card, no actions.
    const { turn: sixTurn } = sixPlayerGame();
    const playGuesserView = viewOf(sixTurn, viewerOf(PLAY_GM));
    expect(playGuesserView.viewerRole).toBe("guesser");
    expect(playGuesserView.currentCard).toBeNull();

    // Playing GM as buzzer police: card + buzz only.
    const gmBuzzer = startGame([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM], {
      packIds: ["synth"],
      teamAssignments: { [PLAY_GM.id]: TEAM_PRESETS[1].id },
    }, { packs: [SYNTH_PACK] });
    const turnGmBuzzer = beginTurn(gmBuzzer.ctx, gmBuzzer.handoff).state;
    const buzzerView = viewOf(turnGmBuzzer, viewerOf(PLAY_GM));
    expect(buzzerView.viewerRole).toBe("buzzer_police");
    expect(buzzerView.currentCard).not.toBeNull();
    expect(buzzerView.canBuzzTaboo).toBe(true);
    expect(buzzerView.canAwardGotIt).toBe(false);
    expect(buzzerView.canPass).toBe(false);
  });

  it("maps viewer roles accurately across advisor, stage and intro views", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, PLAY_GM, MOD_GM]);
    // Intro: competing players are unassigned guessers; moderator & stage are special.
    expect(viewOf(initial, viewerOf(ADA)).viewerRole).toBe("guesser");
    expect(viewOf(initial, viewerOf(MOD_GM)).viewerRole).toBe("moderator");
    expect(viewOf(initial, STAGE_VIEWER).viewerRole).toBe("stage");
    expect(viewOf(initial, STAGE_VIEWER).isCompeting).toBe(false);
    expect(viewOf(initial, STAGE_VIEWER).canActAsGm).toBe(false);
    expect(viewOf(initial, viewerOf(PLAY_GM)).isCompeting).toBe(true);
    expect(viewOf(initial, viewerOf(PLAY_GM)).canActAsGm).toBe(true);
    expect(viewOf(initial, viewerOf(MOD_GM)).isCompeting).toBe(false);
    expect(viewOf(initial, viewerOf(ADA)).isCompeting).toBe(true);

    const handoff = noError(act(ctx, initial, actorOf(MOD_GM), { type: "start_game" }));
    expect(viewOf(handoff, viewerOf(ADA)).viewerRole).toBe("clue_giver");
    expect(viewOf(handoff, viewerOf(CY)).viewerRole).toBe("guesser");
    expect(viewOf(handoff, viewerOf(BEN)).viewerRole).toBe("buzzer_police");
    expect(viewOf(handoff, viewerOf(PLAY_GM)).canStartTurn).toBe(true);
    expect(viewOf(handoff, viewerOf(PLAY_GM)).viewerRole).toBe("guesser");
    expect(viewOf(handoff, viewerOf(MOD_GM)).canStartTurn).toBe(true);
    expect(viewOf(handoff, STAGE_VIEWER).canStartTurn).toBe(false);
    expect(viewOf(handoff, viewerOf(CY)).canStartTurn).toBe(false);
  });

  it("treats a solo-team game gracefully (no buzzer police, card only for clue-giver)", () => {
    const { ctx, handoff } = startGame([ADA, BEN], {
      packIds: ["synth"],
      teamAssignments: { ada: TEAM_PRESETS[0].id, ben: TEAM_PRESETS[0].id },
    }, { packs: [SYNTH_PACK] });
    const turn = beginTurn(ctx, handoff).state;
    expect(turn.teams).toHaveLength(1);
    expect(viewOf(turn, viewerOf(ADA)).viewerRole).toBe("clue_giver");
    expect(viewOf(turn, viewerOf(ADA)).currentCard).not.toBeNull();
    expect(viewOf(turn, viewerOf(BEN)).viewerRole).toBe("guesser");
    expect(viewOf(turn, viewerOf(BEN)).currentCard).toBeNull();
    expect(act(ctx, turn, actorOf(BEN), { type: "buzz_taboo" }).error).toBeTruthy();
    // Moderating GM can still buzz on a normal game, but nobody is on an opposing team.
    expect(act(ctx, turn, { participantId: MOD_GM.id, isGm: true, gmMode: "moderating" }, {
      type: "buzz_taboo",
    }).error).toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Leaderboards & final results                                            */
/* -------------------------------------------------------------------------- */

describe("Leaderboards & final commit", () => {
  it("ranks teams with movement and gives every player their team's score on the leaderboard", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);

    // Turn 1 (team 0): Ada scores 1.
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    let summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;
    const nextHandoff = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;

    // Turn 2 (team 1): Ben scores 3, then Cy (opposing) buzzes once -> team 1 ends on 2.
    let turn2 = beginTurn(ctx, nextHandoff).state;
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    turn2 = noError(act(ctx, turn2, actorOf(CY), { type: "buzz_taboo" }));
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "end_turn" }).state;
    expect(summary2.teams[0]?.score).toBe(1);
    expect(summary2.teams[1]?.score).toBe(2);

    const board = getLeaderboard(summary2);
    expect(board.mode).toBe("team");
    expect(board.unit).toBe("pts");
    expect(board.title).toBe("Team Standings");
    expect(board.entries).toHaveLength(2);
    expect(board.entries[0]).toMatchObject({
      id: TEAM_PRESETS[1].id,
      label: "Sage Owls",
      teamId: TEAM_PRESETS[1].id,
      teamName: "Sage Owls",
      teamColor: TEAM_PRESETS[1].hex,
      score: 2,
      delta: 2,
      rank: 1,
      previousRank: 2,
      badge: "Leading",
    });
    expect(board.entries[0]?.memberIds).toEqual(["ben", "dee"]);
    expect(board.entries[1]).toMatchObject({
      id: TEAM_PRESETS[0].id,
      label: "Terracotta Foxes",
      score: 1,
      rank: 2,
      previousRank: 1,
    });
    expect(board.entries[1]?.delta).toBe(0);

    expect(board.secondaryTitle).toBe("Team Players");
    expect(board.secondaryEntries).toHaveLength(4);
    const byPlayer = new Map((board.secondaryEntries ?? []).map((e) => [e.id, e] as const));
    for (const id of ["ben", "dee"]) {
      expect(byPlayer.get(id)).toMatchObject({
        score: 2,
        rank: 1,
        teamId: TEAM_PRESETS[1].id,
        teamName: "Sage Owls",
        teamColor: TEAM_PRESETS[1].hex,
        badge: "Winner",
      });
    }
    for (const id of ["ada", "cy"]) {
      expect(byPlayer.get(id)).toMatchObject({
        score: 1,
        rank: 2,
        teamId: TEAM_PRESETS[0].id,
        teamName: "Terracotta Foxes",
      });
      expect(byPlayer.get(id)?.avatarColor).toBeTruthy();
      expect(byPlayer.get(id)?.avatarIcon).toBeTruthy();
    }
  });

  it("refreshes stored podium fields when the champions leave on final_podium (R6-11)", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], { roundsPerTeam: 1 });
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    const summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;
    let next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    let turn2 = beginTurn(ctx, next).state;
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "end_turn" }).state;
    const finished = act(ctx, summary2, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.state.phase).toBe("final_podium");
    expect(viewOf(finished.state, STAGE_VIEWER).podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);

    const leftOne = handleParticipantChange(finished.state, {
      type: "left",
      participantId: "ada",
    });
    expect((leftOne.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const leftTwo = handleParticipantChange(leftOne.state, {
      type: "left",
      participantId: "cy",
    });
    expect((leftTwo.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const podium = viewOf(leftTwo.state, STAGE_VIEWER).podium;
    expect(podium?.winnerLabel).toBe(TEAM_PRESETS[1].name);
    expect(podium?.summary).not.toContain(TEAM_PRESETS[0].name);
  });

  it("commits full team standings on the podium with teamId, teamName, highlights and summary", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], { roundsPerTeam: 1 });

    // Turn 1 (team 0): 2 Got Its.
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    let summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;
    expect(summary.teams[0]?.score).toBe(2);

    // Turn 2 (team 1): 2 Got Its then 1 Taboo buzz by Cy -> 1 point.
    let next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    expect(next.phase).toBe("handoff");
    let turn2 = beginTurn(ctx, next).state;
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    turn2 = noError(act(ctx, turn2, actorOf(CY), { type: "buzz_taboo" }));
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "end_turn" }).state;
    const summary2View = viewOf(summary2, viewerOf(BEN));
    expect(summary2View.turnGotItCount).toBe(2);
    expect(summary2View.turnTabooCount).toBe(1);
    expect(summary2.turnHistory[2]).toMatchObject({
      outcome: "taboo",
      buzzedByName: "Cy",
    });

    const finished = act(ctx, summary2, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.state.phase).toBe("final_podium");
    const commit = finished.effects?.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      const result = commit.result;
      expect(result.gameId).toBe("taboo");
      expect(result.standings).toHaveLength(4);

      const first = result.standings.filter((s) => s.rank === 1);
      expect(first.map((s) => s.participantId).sort()).toEqual(["ada", "cy"]);
      for (const standing of first) {
        expect(standing.rawScore).toBe(2);
        expect(standing.teamId).toBe(TEAM_PRESETS[0].id);
        expect(standing.teamName).toBe("Terracotta Foxes");
      }

      const second = result.standings.filter((s) => s.rank === 2);
      expect(second.map((s) => s.participantId).sort()).toEqual(["ben", "dee"]);
      for (const standing of second) {
        expect(standing.rawScore).toBe(1);
        expect(standing.teamId).toBe(TEAM_PRESETS[1].id);
        expect(standing.teamName).toBe("Sage Owls");
      }

      expect(result.summary).toMatch(/Terracotta Foxes/);
      expect(result.summary).toContain("2 points");
      const labels = (result.highlights ?? []).map((h) => h.label);
      expect(labels).toContain("Cards Cleared");
      expect(labels).toContain("Taboo Buzzes");
      expect(labels).toContain("Top Buzzer");
      expect(labels).toContain("Best Turn");
      expect(labels).toContain("Teams");
      const byLabel = new Map((result.highlights ?? []).map((h) => [h.label, h.value] as const));
      expect(byLabel.get("Cards Cleared")).toBe("4");
      expect(byLabel.get("Taboo Buzzes")).toBe("1");
      expect(byLabel.get("Top Buzzer")).toBe("Cy (1)");
      expect(byLabel.get("Best Turn")).toBe("Terracotta Foxes (+2)");
      expect(byLabel.get("Teams")).toBe("2 squads");
    }

    const view = viewOf(finished.state, STAGE_VIEWER);
    expect(view.podium?.winnerLabel).toBe("Terracotta Foxes");
    expect(view.podium?.summary).toContain("Terracotta Foxes");
    expect(view.podium?.highlights.map((h) => h.label)).toContain("Cards Cleared");
    // Podium is only exposed in final_podium.
    expect(viewOf(handoff, STAGE_VIEWER).podium).toBeNull();
    expect(getLeaderboard(finished.state).entries[0]).toMatchObject({
      id: TEAM_PRESETS[0].id,
      score: 2,
      rank: 1,
    });
  });

  it("labels ties on the podium with a shared winner", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], { roundsPerTeam: 1 });
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    let summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;

    let next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    let turn2 = beginTurn(ctx, next).state;
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "end_turn" }).state;
    const finished = act(ctx, summary2, actorOf(MOD_GM), { type: "next_turn" });

    expect(finished.state.phase).toBe("final_podium");
    expect(finished.state.podium?.winnerLabel).toContain("tie");
    expect(finished.state.podium?.summary).toContain("tied at 1");
    const view = viewOf(finished.state, STAGE_VIEWER);
    expect(view.podium?.winnerLabel).toBe("Terracotta Foxes & Sage Owls tie");
  });

  it("builds an empty-safe leaderboard in intro and after an early end with no players", () => {
    const { ctx, initial } = setup([ADA, BEN, CY, DEE, MOD_GM]);
    const board = getLeaderboard(initial);
    expect(board.entries).toHaveLength(2);
    expect(board.secondaryEntries).toHaveLength(4);
    expect(board.entries.every((e) => e.score === 0 && e.rank === 1)).toBe(true);
    expect(board.entries.every((e) => e.badge === undefined)).toBe(true);

    const ended = act(ctx, initial, actorOf(MOD_GM), { type: "end_game" });
    expect(ended.state.phase).toBe("final_podium");
    expect(ended.state.podium?.winnerLabel).toBe("No points scored");
    expect(ended.state.podium?.summary).not.toContain("won with");
    expect(
      ended.effects?.some(
        (e) =>
          e.type === "commit_result" &&
          e.result.standings.length === 4 &&
          e.result.standings.every((row) => row.rawScore === 0),
      ),
    ).toBe(true);

    const empty = setup([MOD_GM]);
    const emptyBoard = getLeaderboard(empty.initial);
    expect(emptyBoard.entries).toEqual([]);
    expect(emptyBoard.secondaryEntries).toEqual([]);
    const emptyEnd = act(empty.ctx, empty.initial, actorOf(MOD_GM), { type: "end_game" });
    expect(emptyEnd.state.phase).toBe("final_podium");
    expect(emptyEnd.state.podium?.winnerLabel).toBe("No winner");
    expect(emptyEnd.effects?.some((e) => e.type === "commit_result")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Participant changes                                                    */
/* -------------------------------------------------------------------------- */

describe("handleParticipantChange", () => {
  it("adds mid-game joiners to the smallest team and exposes team score on leaderboards", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;
    const result = handleParticipantChange(turn, {
      type: "joined",
      participant: EVE,
    });
    expect(result.error).toBeUndefined();
    expect(result.state.roster.some((p) => p.id === "eve")).toBe(true);
    // Teams were 2/2; greedy puts Eve on the first smallest team.
    expect(result.state.teams[0]?.memberIds).toContain("eve");
    expect(turn.roster.some((p) => p.id === "eve")).toBe(false);

    const board = getLeaderboard(result.state);
    const eveEntry = board.secondaryEntries?.find((e) => e.id === "eve");
    expect(eveEntry).toMatchObject({
      teamId: TEAM_PRESETS[0].id,
      teamName: "Terracotta Foxes",
      score: 0,
    });
    // Existing turn continues unaffected.
    expect(result.state.phase).toBe("turn");
    expect(result.state.currentClueGiverId).toBe("ada");
    expect(viewOf(result.state, STAGE_VIEWER).activeClueGiver?.id).toBe("ada");
    void ctx;
  });

  it("expands teams to the configured count when competitors join during intro", () => {
    const one = setup([ADA]);
    expect(one.initial.teams).toHaveLength(1);
    const joined = handleParticipantChange(one.initial, { type: "joined", participant: BEN });
    expect(joined.state.teams.map((t) => t.id)).toEqual([
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
    ]);
    expect(joined.state.teams.map((t) => t.memberIds)).toEqual([["ada"], ["ben"]]);
    expect(joined.state.turnQueue).toEqual([
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
      TEAM_PRESETS[0].id,
      TEAM_PRESETS[1].id,
    ]);

    const none = setup([MOD_GM]);
    expect(none.initial.teams).toEqual([]);
    const firstJoin = handleParticipantChange(none.initial, {
      type: "joined",
      participant: ADA,
    });
    expect(firstJoin.state.teams).toHaveLength(1);
    expect(firstJoin.state.teams[0]?.memberIds).toEqual(["ada"]);
    expect(firstJoin.state.turnQueue).toHaveLength(2);
  });

  it("updates profile details across projections and leaderboards", () => {
    const { handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const changed = participant("ada", {
      nickname: "Ada Prime",
      avatarColor: "indigo",
      avatarIcon: "op_gizmo",
    });
    const result = handleParticipantChange(handoff, {
      type: "profile_updated",
      participant: changed,
    });
    const view = viewOf(result.state, viewerOf(BEN));
    expect(view.activeClueGiver?.nickname).toBe("Ada Prime");
    expect(view.activeClueGiver?.avatarColor).toBe("indigo");
    expect(view.activeClueGiver?.avatarIcon).toBe("op_gizmo");
    expect(view.players.find((p) => p.id === "ada")?.nickname).toBe("Ada Prime");
    expect(getLeaderboard(result.state).secondaryEntries?.find((e) => e.id === "ada")?.label).toBe(
      "Ada Prime",
    );
  });

  it("handles gm_changed from competing to moderating for clue-giver in handoff and turn", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    // Handoff: Ada is clue-giver -> replaced by teammate Cy.
    const inHandoff = handleParticipantChange(handoff, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    });
    expect(inHandoff.state.roster.find((p) => p.id === "ada")?.competing).toBe(false);
    expect(inHandoff.state.teams[0]?.memberIds).toEqual(["cy"]);
    expect(inHandoff.state.phase).toBe("handoff");
    expect(inHandoff.state.currentClueGiverId).toBe("cy");

    // Turn: Ada is clue-giver -> turn ends immediately with clear_timer + buzz.
    const turn = beginTurn(ctx, handoff).state;
    const inTurn = handleParticipantChange(turn, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    });
    expect(inTurn.state.phase).toBe("turn_summary");
    expect(inTurn.state.currentCard).toBeNull();
    expect(inTurn.state.currentClueGiverId).toBeNull();
    expect(inTurn.state.teams[0]?.memberIds).toEqual(["cy"]);
    expect(inTurn.effects).toContainEqual({
      type: "clear_timer",
      timerId: TABOO_TURN_TIMER_ID,
    });
    expect(inTurn.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });

    // Non-clue-giver GM toggle doesn't interrupt the turn.
    const turn2 = beginTurn(ctx, handoff).state;
    const cyMod = handleParticipantChange(turn2, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    });
    expect(cyMod.state.phase).toBe("turn");
    expect(cyMod.state.currentClueGiverId).toBe("ada");
    expect(cyMod.state.teams[0]?.memberIds).toEqual(["ada"]);
  });

  it("adds a moderating GM to a team when switched to playing during intro", () => {
    const mod2 = participant("mod2", {
      nickname: "Mod2",
      avatarColor: "plum",
      avatarIcon: "op_scout",
      isGm: true,
      gmMode: "moderating",
    });
    const { initial } = setup([ADA, BEN, mod2]);
    expect(initial.teams.map((t) => t.memberIds)).toEqual([["ada"], ["ben"]]);
    const res = handleParticipantChange(initial, {
      type: "gm_changed",
      participantId: "mod2",
      isGm: true,
      gmMode: "playing",
    });
    expect(res.state.roster.find((p) => p.id === "mod2")?.competing).toBe(true);
    expect(res.state.teams[0]?.memberIds).toContain("mod2");
    expect(res.state.turnQueue).toHaveLength(4);
  });

  it("handles departures mid-turn: clue-giver ends turn, other players keep it running", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;

    const guesserLeaves = handleParticipantChange(turn, { type: "left", participantId: "cy" });
    expect(guesserLeaves.state.phase).toBe("turn");
    expect(guesserLeaves.state.currentCard).not.toBeNull();
    expect(guesserLeaves.state.teams[0]?.memberIds).toEqual(["ada"]);
    expect(guesserLeaves.effects).toBeUndefined();

    const clueLeaves = handleParticipantChange(turn, { type: "left", participantId: "ada" });
    expect(clueLeaves.state.phase).toBe("turn_summary");
    expect(clueLeaves.state.currentCard).toBeNull();
    expect(clueLeaves.state.currentClueGiverId).toBeNull();
    expect(clueLeaves.state.roster.some((p) => p.id === "ada")).toBe(false);
    expect(clueLeaves.state.teams[0]?.memberIds).toEqual(["cy"]);
    expect(clueLeaves.effects).toContainEqual({
      type: "clear_timer",
      timerId: TABOO_TURN_TIMER_ID,
    });
    expect(clueLeaves.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
  });

  it("replaces or advances when the clue-giver leaves during handoff", () => {
    const { handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const replaced = handleParticipantChange(handoff, { type: "left", participantId: "ada" });
    expect(replaced.state.phase).toBe("handoff");
    expect(replaced.state.currentTeamId).toBe(TEAM_PRESETS[0].id);
    expect(replaced.state.currentClueGiverId).toBe("cy");
    expect(replaced.state.teams[0]?.memberIds).toEqual(["cy"]);

    // If the active team is emptied, handoff advances to the next playable team.
    const soloTeam = setup([ADA, BEN, CY, DEE, MOD_GM], {
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[1].id,
        cy: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
      },
    });
    const started = noError(
      act(soloTeam.ctx, soloTeam.initial, actorOf(MOD_GM), { type: "start_game" }),
    );
    expect(started.currentTeamId).toBe(TEAM_PRESETS[0].id);
    expect(started.currentClueGiverId).toBe("ada");
    const advanced = handleParticipantChange(started, { type: "left", participantId: "ada" });
    expect(advanced.state.teams).toHaveLength(1);
    expect(advanced.state.phase).toBe("handoff");
    expect(advanced.state.currentTeamId).toBe(TEAM_PRESETS[1].id);
    expect(advanced.state.currentClueGiverId).toBe("ben");
    expect(advanced.state.turnIndex).toBe(1);
  });

  it("removes emptied teams and rebuilds the intro queue when players leave in intro", () => {
    const { initial } = setup([ADA, BEN, CY, DEE, MOD_GM], {
      teamAssignments: {
        ada: TEAM_PRESETS[0].id,
        ben: TEAM_PRESETS[1].id,
        cy: TEAM_PRESETS[1].id,
        dee: TEAM_PRESETS[1].id,
      },
    });
    expect(initial.teams).toHaveLength(2);
    const res = handleParticipantChange(initial, { type: "left", participantId: "ada" });
    expect(res.state.teams).toHaveLength(1);
    expect(res.state.teams[0]?.id).toBe(TEAM_PRESETS[1].id);
    expect(res.state.teams[0]?.memberIds).toEqual(["ben", "cy", "dee"]);
    expect(res.state.turnQueue).toEqual([TEAM_PRESETS[1].id, TEAM_PRESETS[1].id]);
  });

  it("ends the turn when the clue-giver disconnects and reassigns in handoff if a connected teammate exists", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;

    const inTurn = handleParticipantChange(turn, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(inTurn.state.phase).toBe("turn_summary");
    expect(inTurn.state.currentCard).toBeNull();
    expect(inTurn.state.roster.find((p) => p.id === "ada")?.connected).toBe(false);
    expect(inTurn.effects).toContainEqual({
      type: "clear_timer",
      timerId: TABOO_TURN_TIMER_ID,
    });
    expect(inTurn.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });

    const inHandoff = handleParticipantChange(handoff, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(inHandoff.state.phase).toBe("handoff");
    expect(inHandoff.state.currentClueGiverId).toBe("cy");
    expect(inHandoff.state.roster.find((p) => p.id === "ada")?.connected).toBe(false);

    const other = handleParticipantChange(turn, { type: "disconnected", participantId: "ben" });
    expect(other.state.phase).toBe("turn");
    expect(other.state.currentCard).not.toBeNull();
    expect(other.state.roster.find((p) => p.id === "ben")?.connected).toBe(false);
    expect(other.effects).toBeUndefined();

    const reconnected = handleParticipantChange(other.state, {
      type: "reconnected",
      participantId: "ben",
    });
    expect(reconnected.state.roster.find((p) => p.id === "ben")?.connected).toBe(true);

    // Unknown participants are ignored without touching state.
    expect(
      handleParticipantChange(turn, { type: "disconnected", participantId: "ghost" }).state,
    ).toBe(turn);
    expect(
      handleParticipantChange(turn, { type: "reconnected", participantId: "ghost" }).state,
    ).toBe(turn);
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Pack loading, validation & deck exhaustion                             */
/* -------------------------------------------------------------------------- */

describe("Custom pack loading & validation", () => {
  it("drops malformed or unsafe cards (target word as forbidden, empties, duplicates)", () => {
    const pack = rawPack("mixed", [
      // valid
      { id: "m-1", word: "Good", forbidden: ["One", "Two", "Three"], category: "Ok", difficulty: "easy" },
      // forbidden equals target (case-insensitive) -> dropped
      { id: "m-2", word: "Taboo", forbidden: ["taboo", "Two", "Three"], category: "Ok", difficulty: "easy" },
      // empty forbidden -> dropped
      { id: "m-3", word: "Blank", forbidden: ["  ", "Two", "Three"], category: "Ok", difficulty: "easy" },
      // duplicate forbidden -> dropped
      { id: "m-4", word: "Dup", forbidden: ["Same", "same", "Three"], category: "Ok", difficulty: "easy" },
      // only two forbidden -> schema invalid -> dropped
      { id: "m-5", word: "Short", forbidden: ["One", "Two"], category: "Ok", difficulty: "easy" },
      // whitespace word -> dropped
      { id: "m-6", word: "   ", forbidden: ["One", "Two", "Three"], category: "Ok", difficulty: "easy" },
      // whitespace category -> dropped
      { id: "m-7", word: "NoCat", forbidden: ["One", "Two", "Three"], category: "   ", difficulty: "easy" },
      // duplicate id of valid card -> dropped
      { id: "m-1", word: "Clone", forbidden: ["One", "Two", "Three"], category: "Ok", difficulty: "easy" },
      // valid, difficulty default missing -> medium
      { id: "m-8", word: "Second", forbidden: ["Four", "Five", "Six"], category: "Ok" },
    ]);
    expect(pack.items).toHaveLength(9);
    const { initial } = setup([ADA, BEN], { packIds: ["mixed"] }, { packs: [pack] });
    expect(initial.packTitles).toEqual(["Pack mixed"]);
    expect(initial.deck.map((c) => c.id).sort()).toEqual(["m-1", "m-8"]);
    expect(initial.deck.find((c) => c.id === "m-8")?.difficulty).toBe("medium");
    // Validator matches engine filtering.
    expect(isPlayableTabooCard(pack.items[0] as TabooCard)).toBe(true);
    expect(isPlayableTabooCard(pack.items[1] as TabooCard)).toBe(false);
  });

  it("falls back safely when a custom pack has zero valid cards", () => {
    const broken = rawPack("broken", [
      { id: "b-1", word: "Nope", forbidden: ["nope", "two", "three"], category: "Bad" },
    ]);
    const { initial } = setup([ADA, BEN], { packIds: ["broken"] }, { packs: [broken] });
    expect(initial.packTitles).toEqual([TABOO_BUILTIN_PACKS[0]?.title]);
    expect(initial.deck).toHaveLength(44);
  });

  it("keeps drawing cards across multiple turns and deck exhaustion without crashing", () => {
    const one = customPack(
      "one-card",
      [{ word: "SoloCard", forbidden: ["Alpha", "Beta", "Gamma"] }],
      "taboo",
    );
    const { ctx, handoff } = startGame(
      [ADA, BEN, CY, DEE, MOD_GM],
      { packIds: ["one-card"], roundsPerTeam: 2, passLimit: -1 },
      { packs: [one], random: seededRandom(5) },
    );
    let state = beginTurn(ctx, handoff).state;
    expect(state.currentCard?.id).toBe("one-card-01");

    // Resolve more cards than the custom pack contains: the custom card recycles.
    for (let i = 0; i < 6; i += 1) {
      const res = act(ctx, state, actorOf(ADA), { type: "got_it" });
      expect(res.error).toBeUndefined();
      state = res.state;
      expect(state.currentCard).not.toBeNull();
    }
    expect(state.turnHistory).toHaveLength(6);
    expect(state.turnHistory.every((r) => r.outcome === "got_it")).toBe(true);
    expect(state.teams[0]?.score).toBe(6);
  });
});

/* -------------------------------------------------------------------------- */
/* 14. QA regressions: event guards, tiny packs & paused disconnects          */
/* -------------------------------------------------------------------------- */

describe("QA regression fixes", () => {
  it("guards next_turn with expectedTurnIndex and refuses unguarded handoff skips", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    expect(handoff.phase).toBe("handoff");
    const handoffView = viewOf(handoff, viewerOf(MOD_GM));
    expect(handoffView.turnIndex).toBe(0);

    // Without expectedTurnIndex, a connected clue-giver's handoff can't be skipped.
    const legacySkip = act(ctx, handoff, actorOf(MOD_GM), { type: "next_turn" });
    expect(legacySkip.error).toBeTruthy();
    expect(legacySkip.state).toBe(handoff);

    // A stale expectedTurnIndex is dropped quietly without advancing.
    const stale = act(ctx, handoff, actorOf(MOD_GM), {
      type: "next_turn",
      expectedPhase: "handoff",
      expectedTurnIndex: handoffView.turnIndex + 1,
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(handoff);

    // Matching expectedTurnIndex advances to the next team.
    const skipped = act(ctx, handoff, actorOf(MOD_GM), {
      type: "next_turn",
      expectedPhase: "handoff",
      expectedTurnIndex: handoffView.turnIndex,
    });
    expect(skipped.error).toBeUndefined();
    expect(skipped.state.turnIndex).toBe(1);
    expect(skipped.state.currentTeamId).toBe(TEAM_PRESETS[1].id);

    // Double-tap from a turn summary: the second stale advance is idempotent.
    const turn = beginTurn(ctx, skipped.state).state;
    const summary = noError(act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }));
    const summaryView = viewOf(summary, viewerOf(MOD_GM));
    const firstNext = act(ctx, summary, actorOf(MOD_GM), {
      type: "next_turn",
      expectedPhase: "turn_summary",
      expectedTurnIndex: summaryView.turnIndex,
    });
    expect(firstNext.error).toBeUndefined();
    expect(firstNext.state.phase).toBe("handoff");
    expect(firstNext.state.turnIndex).toBe(2);
    const secondNext = act(ctx, firstNext.state, actorOf(MOD_GM), {
      type: "next_turn",
      expectedPhase: "turn_summary",
      expectedTurnIndex: summaryView.turnIndex,
    });
    expect(secondNext.error).toBeUndefined();
    expect(secondNext.state).toBe(firstNext.state);
    expect(secondNext.state.turnIndex).toBe(2);
  });

  it("recycles a one-card custom pack instead of injecting built-in cards", () => {
    const one = customPack(
      "solo",
      [{ word: "SoloCard", forbidden: ["Alpha", "Beta", "Gamma"] }],
      "taboo",
    );
    const { ctx, handoff } = startGame(
      [ADA, BEN, CY, DEE, MOD_GM],
      { packIds: ["solo"], roundsPerTeam: 1, passLimit: -1 },
      { packs: [one], random: seededRandom(9) },
    );
    let state = beginTurn(ctx, handoff).state;
    expect(state.currentCard?.id).toBe("solo-01");
    for (let i = 0; i < 4; i += 1) {
      state = noError(act(ctx, state, actorOf(ADA), { type: "got_it" }));
      expect(state.currentCard?.id).toBe("solo-01");
    }
    expect(state.turnHistory.every((record) => record.cardId === "solo-01")).toBe(true);
    expect(state.discard.every((card) => card.id === "solo-01")).toBe(true);
  });

  it("leaves a GM-paused turn intact when the clue-giver disconnects, then closes it on resume", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM]);
    const turn = beginTurn(ctx, handoff).state;
    const paused = noError(act(ctx, turn, actorOf(MOD_GM), { type: "pause_timer" }));
    const cardId = paused.currentCard?.id;

    const dropped = handleParticipantChange(paused, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(dropped.state.phase).toBe("turn");
    expect(dropped.state.paused).toBe(true);
    expect(dropped.state.currentCard?.id).toBe(cardId);
    expect(dropped.state.roster.find((p) => p.id === "ada")?.connected).toBe(false);
    expect(dropped.effects).toBeUndefined();

    const resumed = act(ctx, dropped.state, actorOf(MOD_GM), { type: "resume_timer" });
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.phase).toBe("turn_summary");
    expect(resumed.state.paused).toBe(false);
    expect(resumed.state.currentCard).toBeNull();
    expect(resumed.effects).toContainEqual({
      type: "clear_timer",
      timerId: TABOO_TURN_TIMER_ID,
    });
    expect(resumed.effects).toContainEqual({ type: "cue_sound", cue: "buzz" });
  });

  it("emits scoreless podium copy with standings intact when every team finishes on zero", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], { roundsPerTeam: 1 });
    let state = beginTurn(ctx, handoff).state;
    state = noError(act(ctx, state, actorOf(MOD_GM), { type: "end_turn" }));
    const firstNext = noError(act(ctx, state, actorOf(MOD_GM), { type: "next_turn" }));
    state = beginTurn(ctx, firstNext).state;
    state = noError(act(ctx, state, actorOf(MOD_GM), { type: "end_turn" }));
    const finished = act(ctx, state, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.state.phase).toBe("final_podium");
    const view = viewOf(finished.state, STAGE_VIEWER);
    expect(view.podium?.winnerLabel).toBe("No points scored");
    expect(view.podium?.summary).not.toContain("won with 0");
    expect(view.podium?.summary).not.toContain("tied at 0");
    const commit = finished.effects?.find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings).toHaveLength(4);
      expect(commit.result.standings.every((row) => row.rawScore === 0)).toBe(true);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* 12. Server module wiring                                                   */
/* -------------------------------------------------------------------------- */

describe("tabooServerModule", () => {
  it("wires manifest, schemas and full lifecycle hooks", () => {
    expect(tabooServerModule.manifest).toBe(TABOO_MANIFEST);
    expect(tabooServerModule.defaultConfig).toEqual(DEFAULT_TABOO_CONFIG);
    expect(tabooServerModule.configSchema.parse({}).turnSeconds).toBe(60);
    expect(tabooServerModule.actionSchema.parse({ type: "got_it" })).toEqual({ type: "got_it" });

    const ctx = makeCtx([ADA, BEN, CY, DEE, MOD_GM]);
    const created = tabooServerModule.createInitialState(ctx, DEFAULT_TABOO_CONFIG);
    expect(created.state.phase).toBe("intro");
    expect(tabooServerModule.isFinished(created.state as TabooState)).toBe(false);
    expect(tabooServerModule.getLeaderboard(created.state as TabooState)?.entries).toHaveLength(2);

    const started = tabooServerModule.handleAction(
      ctx,
      created.state as TabooState,
      actorOf(MOD_GM),
      { type: "start_game" },
    );
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("handoff");

    const turn = tabooServerModule.handleAction(
      ctx,
      started.state as TabooState,
      actorOf(ADA),
      { type: "start_turn" },
    );
    expect(turn.error).toBeUndefined();
    expect(turn.state.phase).toBe("turn");

    const timedOut = tabooServerModule.handleTimer(
      ctx,
      turn.state as TabooState,
      TABOO_TURN_TIMER_ID,
    );
    expect(timedOut.state.phase).toBe("turn_summary");

    const projected = tabooServerModule.projectState(
      timedOut.state as TabooState,
      viewerOf(BEN),
    ) as TabooView;
    expect(projected.phase).toBe("turn_summary");
    expect(projected.currentCard).toBeNull();

    const changed = tabooServerModule.handleParticipantChange(
      ctx,
      timedOut.state as TabooState,
      {
        type: "profile_updated",
        participant: participant("ada", { nickname: "Ada Prime" }),
      },
    );
    expect(changed.state.roster.find((p) => p.id === "ada")?.nickname).toBe("Ada Prime");
  });
});

/* -------------------------------------------------------------------------- */
/* 13. Regression fixes: handoff dead-ends, offline clue-givers, card races   */
/* -------------------------------------------------------------------------- */

describe("Regression fixes", () => {
  it("finishes the game instead of dead-ending handoff when the last scheduled clue-giver is removed", () => {
    // `left` on the only competing player during handoff.
    const leftScene = startGame([ADA, MOD_GM], { roundsPerTeam: 2 });
    const afterLeft = handleParticipantChange(leftScene.handoff, {
      type: "left",
      participantId: "ada",
    });
    expect(afterLeft.state.phase).toBe("final_podium");
    expect(afterLeft.state.currentTeamId).toBeNull();
    expect(afterLeft.state.currentClueGiverId).toBeNull();
    expect(afterLeft.state.podium).not.toBeNull();
    expect(afterLeft.effects).toContainEqual(
      expect.objectContaining({ type: "commit_result" }),
    );
    const leftView = viewOf(afterLeft.state, STAGE_VIEWER);
    expect(leftView.phase).toBe("final_podium");
    expect(leftView.currentTeamId).toBeNull();
    expect(leftView.activeClueGiver).toBeNull();
    expect(leftView.podium).not.toBeNull();

    // `gm_changed` (playing -> moderating) on the only competing player during handoff.
    const gmScene = startGame([ADA, MOD_GM], { roundsPerTeam: 2 });
    const afterGm = handleParticipantChange(gmScene.handoff, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    });
    expect(afterGm.state.phase).toBe("final_podium");
    expect(afterGm.state.currentTeamId).toBeNull();
    expect(afterGm.state.currentClueGiverId).toBeNull();
    expect(afterGm.state.podium).not.toBeNull();
    expect(afterGm.effects).toContainEqual(
      expect.objectContaining({ type: "commit_result" }),
    );
  });

  it("blocks start_turn for a disconnected solo clue-giver but lets a GM skip to the next team", () => {
    const { ctx, handoff } = startGame(
      [ADA, BEN, CY, DEE, MOD_GM],
      {
        teamAssignments: {
          ada: TEAM_PRESETS[0].id,
          ben: TEAM_PRESETS[1].id,
          cy: TEAM_PRESETS[1].id,
          dee: TEAM_PRESETS[1].id,
        },
      },
    );
    expect(handoff.currentTeamId).toBe(TEAM_PRESETS[0].id);
    expect(handoff.currentClueGiverId).toBe("ada");

    const offline = handleParticipantChange(handoff, {
      type: "disconnected",
      participantId: "ada",
    });
    expect(offline.state.phase).toBe("handoff");
    expect(offline.state.currentClueGiverId).toBe("ada");
    expect(offline.state.roster.find((p) => p.id === "ada")?.connected).toBe(false);
    const gmView = viewOf(offline.state, viewerOf(MOD_GM));
    expect(gmView.activeClueGiver?.id).toBe("ada");
    expect(gmView.players.find((p) => p.id === "ada")?.connected).toBe(false);
    expect(gmView.canStartTurn).toBe(false);

    const blocked = act(ctx, offline.state, actorOf(MOD_GM), { type: "start_turn" });
    expect(blocked.error).toBe(
      "Wait for the clue-giver to reconnect or skip to the next team.",
    );
    const blockedBySelf = act(ctx, offline.state, actorOf(ADA), { type: "start_turn" });
    expect(blockedBySelf.error).toBe(
      "Wait for the clue-giver to reconnect or skip to the next team.",
    );

    // GM skips past the offline team's handoff to the next playable team.
    const skipped = act(ctx, offline.state, actorOf(MOD_GM), { type: "next_turn" });
    expect(skipped.error).toBeUndefined();
    expect(skipped.state.phase).toBe("handoff");
    expect(skipped.state.currentTeamId).toBe(TEAM_PRESETS[1].id);
    expect(skipped.state.currentClueGiverId).toBe("ben");
    const started = act(ctx, skipped.state, actorOf(BEN), { type: "start_turn" });
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("turn");
  });

  it("rejects stale cross-card got_it, buzz_taboo and pass actions via cardSequence", () => {
    const { ctx, handoff } = startGame(
      [ADA, BEN, CY, DEE, MOD_GM],
      { packIds: ["synth"] },
      { packs: [SYNTH_PACK] },
    );
    const { state: turn } = beginTurn(ctx, handoff);
    const before = viewOf(turn, viewerOf(ADA));
    expect(before.cardSequence).toBeGreaterThan(0);
    const firstSequence = before.cardSequence;
    const firstCardId = before.currentCard?.id;
    expect(firstCardId).toBeTruthy();

    const scored = act(ctx, turn, actorOf(ADA), {
      type: "got_it",
      expectedCardSequence: firstSequence,
    });
    expect(scored.error).toBeUndefined();
    const afterScore = scored.state;
    expect(afterScore.cardSequence).toBe(firstSequence + 1);
    const nextCardId = viewOf(afterScore, viewerOf(ADA)).currentCard?.id;
    expect(nextCardId).toBeTruthy();
    expect(nextCardId).not.toBe(firstCardId);

    // An in-flight buzz racing the got_it must not penalize or discard the new card.
    const staleBuzz = act(ctx, afterScore, actorOf(BEN), {
      type: "buzz_taboo",
      expectedCardSequence: firstSequence,
    });
    expect(staleBuzz.error).toBeTruthy();
    expect(staleBuzz.state).toBe(afterScore);

    const staleBuzzId = act(ctx, afterScore, actorOf(BEN), {
      type: "buzz_taboo",
      expectedCardId: firstCardId,
    });
    expect(staleBuzzId.error).toBeTruthy();
    expect(staleBuzzId.state).toBe(afterScore);

    const stalePass = act(ctx, afterScore, actorOf(ADA), {
      type: "pass",
      expectedCardSequence: firstSequence,
    });
    expect(stalePass.error).toBeTruthy();
    expect(stalePass.state).toBe(afterScore);

    expect(afterScore.turnHistory).toHaveLength(1);
    expect(afterScore.teams[0]?.score).toBe(1);
    expect(afterScore.teams[1]?.score).toBe(0);

    // Fresh actions carrying the current sequence succeed and bump the sequence again.
    const freshBuzz = act(ctx, afterScore, actorOf(BEN), {
      type: "buzz_taboo",
      expectedCardSequence: afterScore.cardSequence,
      expectedCardId: nextCardId,
    });
    expect(freshBuzz.error).toBeUndefined();
    expect(freshBuzz.state.cardSequence).toBe(afterScore.cardSequence + 1);
    expect(freshBuzz.state.teams[0]?.score).toBe(0);
  });

  it("recomputes playable totals and the final-podium CTA after a team is eliminated", () => {
    const { ctx, handoff } = startGame(
      [ADA, BEN, CY, DEE, MOD_GM],
      { roundsPerTeam: 1 },
    );
    // Turn 1: team 0 (Ada clue-giver, Cy teammate).
    const { state: turn } = beginTurn(ctx, handoff);
    const scored = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));

    // Both members of team 0 leave mid-turn; the turn ends and the team is gone.
    const afterAda = handleParticipantChange(scored, { type: "left", participantId: "ada" });
    const afterCy = handleParticipantChange(afterAda.state, {
      type: "left",
      participantId: "cy",
    });
    expect(afterCy.state.phase).toBe("turn_summary");
    expect(afterCy.state.teams).toHaveLength(1);

    const recapView = viewOf(afterCy.state, viewerOf(MOD_GM));
    expect(recapView.hasNextPlayableTurn).toBe(true);
    expect(recapView.totalTurns).toBe(2);
    expect(recapView.turnNumber).toBe(1);

    // Advance to team 1's turn and finish it.
    const nextHandoff = act(ctx, afterCy.state, actorOf(MOD_GM), { type: "next_turn" });
    expect(nextHandoff.error).toBeUndefined();
    expect(nextHandoff.state.currentTeamId).toBe(TEAM_PRESETS[1].id);
    const { state: team1Turn } = beginTurn(ctx, nextHandoff.state);
    const ended = handleTimer(team1Turn, TABOO_TURN_TIMER_ID);
    expect(ended.state.phase).toBe("turn_summary");

    const finalRecapView = viewOf(ended.state, viewerOf(MOD_GM));
    expect(finalRecapView.hasNextPlayableTurn).toBe(false);
    expect(finalRecapView.totalTurns).toBe(2);
    expect(finalRecapView.turnNumber).toBe(2);

    const finished = act(ctx, ended.state, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.error).toBeUndefined();
    expect(finished.state.phase).toBe("final_podium");
  });
});

/* -------------------------------------------------------------------------- */
/* Round 2 live-verified regressions                                          */
/* -------------------------------------------------------------------------- */

describe("Round 2 Taboo regressions", () => {
  it("keeps turn progress stable (1/4 -> 2/4 -> 3/4 -> 4/4) across a 4-turn game", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], {
      roundsPerTeam: 2,
    });
    expect(viewOf(handoff, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 1,
      totalTurns: 4,
    });

    let current = handoff;
    let expectedTurn = 1;
    while (expectedTurn <= 4) {
      const view = viewOf(current, viewerOf(MOD_GM));
      expect(view.turnNumber).toBe(expectedTurn);
      expect(view.totalTurns).toBe(4);
      const turn = beginTurn(ctx, current).state;
      const ended = noError(act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }));
      const recap = viewOf(ended, viewerOf(MOD_GM));
      expect(recap.turnNumber).toBe(expectedTurn);
      expect(recap.totalTurns).toBe(4);
      const next = act(ctx, ended, actorOf(MOD_GM), { type: "next_turn" });
      if (expectedTurn < 4) {
        expect(next.state.phase).toBe("handoff");
        current = next.state;
      } else {
        expect(next.state.phase).toBe("final_podium");
      }
      expectedTurn += 1;
    }
  });

  it("never double-counts skipped retired team slots after a mid-game team elimination", () => {
    const assignments = {
      ada: TEAM_PRESETS[0].id,
      dee: TEAM_PRESETS[0].id,
      ben: TEAM_PRESETS[1].id,
      eve: TEAM_PRESETS[1].id,
      cy: TEAM_PRESETS[2].id,
      fin: TEAM_PRESETS[2].id,
    };
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, EVE, FIN, MOD_GM], {
      teamCount: 3,
      roundsPerTeam: 2,
      teamAssignments: assignments,
    });
    expect(viewOf(handoff, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 1,
      totalTurns: 6,
    });

    // Turn 1 (team 0) completes normally.
    const turn1 = beginTurn(ctx, handoff).state;
    const summary1 = noError(act(ctx, turn1, actorOf(MOD_GM), { type: "end_turn" }));
    expect(viewOf(summary1, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 1,
      totalTurns: 6,
    });

    // Turn 2 (team 1): both members leave mid-turn; the team is retired.
    const handoff2 = noError(act(ctx, summary1, actorOf(MOD_GM), { type: "next_turn" }));
    const turn2 = beginTurn(ctx, handoff2).state;
    const afterBen = handleParticipantChange(turn2, { type: "left", participantId: "ben" });
    const afterEve = handleParticipantChange(afterBen.state, {
      type: "left",
      participantId: "eve",
    });
    expect(afterEve.state.phase).toBe("turn_summary");
    expect(viewOf(afterEve.state, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 2,
      totalTurns: 5,
    });

    // Remaining turns (team 2, team 0, team 2) advance 3/5 -> 4/5 -> 5/5 with no jump.
    const handoff3 = noError(act(ctx, afterEve.state, actorOf(MOD_GM), { type: "next_turn" }));
    expect(viewOf(handoff3, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 3,
      totalTurns: 5,
    });
    const turn3 = beginTurn(ctx, handoff3).state;
    const summary3 = noError(act(ctx, turn3, actorOf(MOD_GM), { type: "end_turn" }));
    expect(viewOf(summary3, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 3,
      totalTurns: 5,
    });

    const handoff4 = noError(act(ctx, summary3, actorOf(MOD_GM), { type: "next_turn" }));
    expect(viewOf(handoff4, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 4,
      totalTurns: 5,
    });
    const turn4 = beginTurn(ctx, handoff4).state;
    const summary4 = noError(act(ctx, turn4, actorOf(MOD_GM), { type: "end_turn" }));
    expect(viewOf(summary4, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 4,
      totalTurns: 5,
    });

    // Skip the retired team's second slot and play the final live turn.
    const handoff5 = noError(act(ctx, summary4, actorOf(MOD_GM), { type: "next_turn" }));
    expect(handoff5.currentTeamId).toBe(TEAM_PRESETS[2].id);
    expect(viewOf(handoff5, viewerOf(MOD_GM))).toMatchObject({
      turnNumber: 5,
      totalTurns: 5,
    });
  });

  it("records the real floored buzz delta (0 at the floor) and reconciles toasts and recap", () => {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], { roundsPerTeam: 1 });
    const turn = beginTurn(ctx, handoff).state;

    // Team 0 is at 0, so the buzz is floored: no phantom -1 in history/toast.
    const floored = act(ctx, turn, actorOf(BEN), { type: "buzz_taboo" });
    expect(floored.error).toBeUndefined();
    expect(floored.state.teams[0]?.score).toBe(0);
    expect(floored.state.teams[0]?.lastTurnDelta).toBe(0);
    expect(floored.state.turnHistory.at(-1)).toMatchObject({
      outcome: "taboo",
      pointsDelta: 0,
    });
    const flooredToast = floored.effects?.find((e) => e.type === "toast");
    expect(flooredToast && flooredToast.type === "toast" ? flooredToast.message : "").toContain(
      "(floored at 0)",
    );
    expect(flooredToast && flooredToast.type === "toast" ? flooredToast.message : "").not.toContain(
      "(-1)",
    );

    // Score twice, then buzz: actual -1 is recorded and matches the recap delta.
    let current = noError(act(ctx, floored.state, actorOf(ADA), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(ADA), { type: "got_it" }));
    const buzzed = act(ctx, current, actorOf(BEN), { type: "buzz_taboo" });
    expect(buzzed.error).toBeUndefined();
    expect(buzzed.state.teams[0]?.score).toBe(1);
    expect(buzzed.state.teams[0]?.lastTurnDelta).toBe(1);
    expect(buzzed.state.turnHistory.at(-1)).toMatchObject({
      outcome: "taboo",
      pointsDelta: -1,
    });
    const debitedToast = buzzed.effects?.find((e) => e.type === "toast");
    expect(debitedToast && debitedToast.type === "toast" ? debitedToast.message : "").toContain(
      "(-1)",
    );
    const historySum = buzzed.state.turnHistory.reduce(
      (sum, record) => sum + record.pointsDelta,
      0,
    );
    expect(historySum).toBe(buzzed.state.teams[0]?.lastTurnDelta);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regressions                                                        */
/* -------------------------------------------------------------------------- */

describe("Taboo Round 5 regressions", () => {
  it("keeps a scored sole-member squad on the board and podium after switching to moderating (R3-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    expect(handoff.currentTeamId).toBe(teamAId);
    expect(handoff.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada"]);

    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    const summary = noError(act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }));
    expect(summary.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const switched = handleParticipantChange(summary, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    // Scored squad stays alive with an empty roster while its member moderates.
    expect(switched.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    expect(switched.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const board = getLeaderboard(switched);
    expect(board.entries.find((entry) => entry.id === teamAId)).toMatchObject({
      score: 1,
      rank: 1,
      badge: "Leading",
    });
    expect(board.secondaryEntries?.find((entry) => entry.id === "ada")?.score).toBe(1);

    const podiumResult = act(ctx, switched, actorOf(MOD_GM), { type: "end_game" });
    expect(podiumResult.state.phase).toBe("final_podium");
    expect(podiumResult.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "ada")).toMatchObject({
      rawScore: 1,
      rank: 1,
      teamId: teamAId,
    });
  });

  it("still drops a scored squad when its last member leaves (R4)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    const summary = noError(act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }));
    expect(summary.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const left = handleParticipantChange(summary, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(left.teams.some((t) => t.id === teamAId)).toBe(false);
    const board = getLeaderboard(left);
    expect(board.entries.map((entry) => entry.id)).toEqual([teamBId]);
    expect(board.secondaryEntries?.some((entry) => entry.id === "ada")).toBe(false);
  });

  it("restores a sole-member squad when toggling back from moderating (R3-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { handoff } = startGame([PLAY_GM, ADA, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 1,
      teamAssignments: { "gm-play": teamAId, ada: teamBId },
    });
    expect(handoff.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(handoff.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);

    const moderating = handleParticipantChange(handoff, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderating.teams.map((t) => t.id)).toEqual([teamBId]);

    const restored = handleParticipantChange(moderating, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(restored.teams.find((t) => t.id === teamBId)?.memberIds).toEqual(["ada"]);
    expect(restored.teams.find((t) => t.id === teamAId)).toMatchObject({
      name: TEAM_PRESETS[0].name,
      colorId: TEAM_PRESETS[0].colorId,
      hex: TEAM_PRESETS[0].hex,
      score: 0,
    });
  });

  it("returns a playing GM to their scored squad instead of merging into a rival (R3-01)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([PLAY_GM, ADA, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 1,
      teamAssignments: { "gm-play": teamAId, ada: teamBId },
    });
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(PLAY_GM), { type: "got_it" }));
    const summary = noError(act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }));
    expect(summary.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const moderating = handleParticipantChange(summary, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(moderating.teams.find((t) => t.id === teamAId)?.memberIds).toEqual([]);
    expect(moderating.teams.find((t) => t.id === teamAId)?.score).toBe(1);

    const restored = handleParticipantChange(moderating, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(restored.teams.map((t) => t.id)).toEqual([teamAId, teamBId]);
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["gm-play"]);
    expect(restored.teams.find((t) => t.id === teamAId)?.score).toBe(1);
    expect(restored.teams.find((t) => t.id === teamBId)?.memberIds).toEqual(["ada"]);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 5 regressions", () => {
  it("never auto-balances a late joiner onto a retained score-only squad (R5-05)", () => {
    const teamA = TEAM_PRESETS[0].id;
    const teamB = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE], {
      roundsPerTeam: 1,
      teamAssignments: { ada: teamA, ben: teamA, cy: teamB, dee: teamB },
    });
    let current = beginTurn(ctx, handoff).state;
    const scoringTeamId = current.currentTeamId;
    expect(scoringTeamId).toBeTruthy();
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    expect(
      current.teams.find((team) => team.id === scoringTeamId)?.score,
    ).toBe(1);

    // Everyone on the scoring squad switches to moderating, leaving a retained
    // score-only squad with zero competing members.
    const scoringMembers = [
      ...(current.teams.find((team) => team.id === scoringTeamId)?.memberIds ?? []),
    ];
    expect(scoringMembers.length).toBeGreaterThan(0);
    for (const id of scoringMembers) {
      current = handleParticipantChange(current, {
        type: "gm_changed",
        participantId: id,
        isGm: true,
        gmMode: "moderating",
      }).state;
    }
    const retained = current.teams.find((team) => team.id === scoringTeamId);
    expect(retained).toBeDefined();
    expect(retained?.memberIds).toEqual([]);

    const joined = handleParticipantChange(current, { type: "joined", participant: EVE }).state;
    expect(joined.teams.find((team) => team.id === scoringTeamId)?.memberIds).not.toContain("eve");
    const otherTeamId = scoringTeamId === teamA ? teamB : teamA;
    expect(joined.teams.find((team) => team.id === otherTeamId)?.memberIds).toContain("eve");
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium refresh (R7-02)                                                */
/* -------------------------------------------------------------------------- */

describe("Taboo post-podium podium refresh", () => {
  function playToPodium() {
    const { ctx, handoff } = startGame([ADA, BEN, CY, DEE, MOD_GM], {
      roundsPerTeam: 1,
    });
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    const summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;
    const next = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    let turn2 = beginTurn(ctx, next).state;
    turn2 = noError(act(ctx, turn2, actorOf(BEN), { type: "got_it" }));
    turn2 = noError(act(ctx, turn2, actorOf(CY), { type: "buzz_taboo" }));
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "end_turn" }).state;
    const finished = act(ctx, summary2, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.state.phase).toBe("final_podium");
    return { ctx, state: finished.state };
  }

  it("refreshes stored podium on profile_updated and gm_changed without re-committing (R7-02)", () => {
    const { ctx, state } = playToPodium();
    expect(
      state.podium?.highlights.find((h) => h.label === "Top Buzzer")?.value,
    ).toBe("Cy (1)");

    const renamed = handleParticipantChange(state, {
      type: "profile_updated",
      participant: { ...CY, nickname: "Cy Buzzer" },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(
      renamed.state.podium?.highlights.find((h) => h.label === "Top Buzzer")?.value,
    ).toBe("Cy Buzzer (1)");
    expect(viewOf(renamed.state, STAGE_VIEWER).podium?.highlights).toEqual(
      renamed.state.podium?.highlights,
    );

    const tampered: TabooState = {
      ...renamed.state,
      roster: renamed.state.roster.map((p) =>
        p.id === "cy" ? { ...p, nickname: "GM Refresh Cy" } : p,
      ),
    };
    const gmSwitched = handleParticipantChange(tampered, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect((gmSwitched.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(
      gmSwitched.state.podium?.highlights.find((h) => h.label === "Top Buzzer")?.value,
    ).toBe("GM Refresh Cy (1)");
  });

  it("restores a played sole-member squad, Team Players entry and myTeam after Playing -> Moderating -> Playing at final_podium (R8-02)", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    let turn = beginTurn(ctx, handoff).state;
    turn = noError(act(ctx, turn, actorOf(ADA), { type: "got_it" }));
    const summary = act(ctx, turn, actorOf(MOD_GM), { type: "end_turn" }).state;
    const nextTurn = act(ctx, summary, actorOf(MOD_GM), { type: "next_turn" }).state;
    let turn2 = beginTurn(ctx, nextTurn).state;
    const summary2 = act(ctx, turn2, actorOf(MOD_GM), { type: "end_turn" }).state;
    const finished = act(ctx, summary2, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.state.phase).toBe("final_podium");
    expect(finished.state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);

    const moderating = handleParticipantChange(finished.state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const restored = handleParticipantChange(moderating, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(restored.teams.find((t) => t.id === teamAId)?.memberIds).toEqual(["ada"]);
    expect(restored.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    const adaView = viewOf(restored, viewerOf(ADA));
    expect(adaView.myTeamId).toBe(teamAId);
    expect(
      adaView.teams.find((t) => t.id === teamAId)?.memberIds ?? [],
    ).toContain("ada");
    const board = getLeaderboard(restored);
    expect(board.secondaryEntries?.find((entry) => entry.id === "ada")?.teamId).toBe(teamAId);
    expect(board.entries[0]).toMatchObject({ id: teamAId, score: 1, memberIds: ["ada"] });
  });
});

/* -------------------------------------------------------------------------- */
/* Round 9 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 9 regressions", () => {
  it("R9-01: returning competitor and late joiner never inherit a retained score-only squad", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      roundsPerTeam: 2,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    // Turn 1 is Team A — end it without scoring to reach Team B's turn.
    let current = beginTurn(ctx, handoff).state;
    expect(current.currentTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    expect(current.teams.find((team) => team.id === teamBId)?.score).toBe(1);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    expect(current.phase).toBe("turn_summary");

    // Team B scores then switches to moderating -> retained score-only squad.
    let next = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.find((team) => team.id === teamBId)).toMatchObject({
      score: 1,
      memberIds: [],
    });

    // Team A (0 pts) switches to moderating -> its squad is pruned.
    next = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.map((team) => team.id)).toEqual([teamBId]);

    // Returning non-scoring competitor restores their own 0-score squad instead
    // of inheriting Team B's points.
    const returned = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(returned.teams.find((team) => team.id === teamBId)?.memberIds).not.toContain(
      "ada",
    );
    expect(returned.teams.find((team) => team.id === teamAId)).toMatchObject({
      score: 0,
      memberIds: ["ada"],
    });

    // After Team A leaves too, a late joiner must receive a fresh 0-score squad.
    const afterLeave = handleParticipantChange(returned, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(afterLeave.teams.map((team) => team.id)).toEqual([teamBId]);
    const joined = handleParticipantChange(afterLeave, {
      type: "joined",
      participant: EVE,
    }).state;
    const eveTeam = joined.teams.find((team) => team.memberIds.includes("eve"));
    expect(eveTeam).toBeDefined();
    expect(eveTeam?.id).not.toBe(teamBId);
    expect(eveTeam?.score).toBe(0);
    expect(joined.teams.find((team) => team.id === teamBId)).toMatchObject({
      score: 1,
      memberIds: [],
    });
  });
});

/* -------------------------------------------------------------------------- */
/* Round 10 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 10 regressions", () => {
  it("R10-01: fresh squad reusing a retired preset id clears stale delta and rank history", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const teamCId = TEAM_PRESETS[2].id;
    const { ctx, handoff } = startGame([ADA, BEN, CY, MOD_GM], {
      teamCount: 3,
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId, cy: teamCId },
    });

    // Turn 1 (Team A) scores 1 and ends.
    let current = beginTurn(ctx, handoff).state;
    expect(current.currentTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));

    // Turn 2 (Team B) scores 1 and ends.
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));

    // Turn 3 (Team C) scores 2 and ends, recording C's delta and rank history.
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(teamCId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    expect(current.phase).toBe("turn_summary");
    expect(current.lastDeltas[teamCId]).toBe(2);
    expect(current.previousRanks[teamCId]).toBeDefined();
    expect(current.turnStartScores[teamCId]).toBe(0);

    // A and B switch to moderating -> retained score-only squads. C is kicked -> pruned.
    let next = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    next = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    }).state;
    next = handleParticipantChange(next, {
      type: "left",
      participantId: "cy",
    }).state;
    expect(next.teams.map((team) => team.id)).toEqual([teamAId, teamBId]);

    // Newcomer gets a fresh Team C (reusing the retired preset id) with zero stale history.
    const joined = handleParticipantChange(next, {
      type: "joined",
      participant: EVE,
    }).state;
    const freshTeam = joined.teams.find((team) => team.memberIds.includes("eve"));
    expect(freshTeam).toBeDefined();
    expect(freshTeam?.id).toBe(teamCId);
    expect(freshTeam?.score).toBe(0);

    const board = getLeaderboard(joined);
    const freshEntry = board.entries.find((entry) => entry.id === teamCId);
    expect(freshEntry).toBeDefined();
    expect(freshEntry?.delta).toBe(0);
    expect(freshEntry?.previousRank).toBeUndefined();

    // Reused preset id must NOT inherit the departed squad's bestTurn award;
    // the highlight now falls back to a surviving live squad's +1 turn.
    expect(joined.bestTurnByTeam[teamCId]).toBeUndefined();
    expect(joined.bestTurnTeamId).not.toBe(teamCId);
    expect(joined.bestTurnPoints).toBe(1);
    const finished = noError(act(ctx, joined, actorOf(MOD_GM), { type: "end_game" }));
    const bestTurnHighlight = finished.podium?.highlights.find((h) => h.label === "Best Turn");
    expect(bestTurnHighlight?.value).not.toContain(TEAM_PRESETS[2].name);
    expect(bestTurnHighlight?.value).not.toContain("+2");
    expect(bestTurnHighlight?.value).toBe(`${TEAM_PRESETS[0].name} (+1)`);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 13 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 13 regressions", () => {
  function startTwoSquadTwoRoundMatch() {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 2,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    // Turn 1 (Team A) ends scoreless; advance to Team B.
    let current = beginTurn(ctx, handoff).state;
    expect(current.currentTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));
    // Turn 2 (Team B) scores 1 and ends.
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    return { ctx, state: current, teamAId, teamBId };
  }

  function retireBothSquadsAndJoinEveOnFreshTeamA(
    ctx: GameContext,
    state: TabooState,
    teamAId: string,
    teamBId: string,
  ): { state: TabooState; freshTeamId: string } {
    // Ben moderates his scored squad -> retained score-only Team B.
    let next = handleParticipantChange(state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.find((team) => team.id === teamBId)).toMatchObject({
      score: 1,
      memberIds: [],
    });
    // Ada moderates her 0-point squad -> Team A pruned, no scored flag.
    next = handleParticipantChange(next, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(next.teams.map((team) => team.id)).toEqual([teamBId]);
    const ada = next.roster.find((p) => p.id === "ada");
    expect(ada?.formerTeamId).toBe(teamAId);
    expect(ada?.formerTeamScored).toBe(false);
    // Eve joins -> brand-new Team A reusing the retired preset id.
    next = handleParticipantChange(next, {
      type: "joined",
      participant: EVE,
    }).state;
    const freshTeam = next.teams.find((team) => team.memberIds.includes("eve"));
    expect(freshTeam?.id).toBe(teamAId);
    expect(freshTeam?.score).toBe(0);
    // Reclaiming the retired preset id clears Ada's stale former-team link.
    expect(next.roster.find((p) => p.id === "ada")?.formerTeamId).toBeUndefined();
    expect(next.roster.find((p) => p.id === "ada")?.formerTeamScored).toBe(false);
    return { state: next, freshTeamId: freshTeam?.id ?? teamAId };
  }

  it("R13-A: recreated squad reusing a retired preset id never credits its old ex-member", () => {
    const { ctx, state, teamAId, teamBId } = startTwoSquadTwoRoundMatch();
    const fresh = retireBothSquadsAndJoinEveOnFreshTeamA(ctx, state, teamAId, teamBId);

    // Turn 3 (fresh Team A) scores 1.
    let current = noError(act(ctx, fresh.state, actorOf(MOD_GM), { type: "next_turn" }));
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(fresh.freshTeamId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    expect(current.teams.find((team) => team.id === teamAId)?.score).toBe(1);

    const board = getLeaderboard(current);
    expect(board.secondaryEntries?.some((entry) => entry.id === "ada")).toBe(false);

    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "end_game" });
    expect(podiumResult.error).toBeUndefined();
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
    expect(commit.result.standings.some((s) => s.participantId === "eve")).toBe(true);
  });

  it("R13-A: fresh squad still drops on its last member leaving despite an old ex-member", () => {
    const { ctx, state, teamAId, teamBId } = startTwoSquadTwoRoundMatch();
    const fresh = retireBothSquadsAndJoinEveOnFreshTeamA(ctx, state, teamAId, teamBId);

    // Turn 3 (fresh Team A) scores 1.
    let current = noError(act(ctx, fresh.state, actorOf(MOD_GM), { type: "next_turn" }));
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(fresh.freshTeamId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    expect(current.teams.find((team) => team.id === teamAId)?.score).toBe(1);

    // Even if the old ex-member still carried a stale unscored link to Team A,
    // the fresh squad must be pruned when its last competing member leaves (R4).
    const tampered: TabooState = {
      ...current,
      roster: current.roster.map((p) =>
        p.id === "ada"
          ? { ...p, formerTeamId: teamAId, formerTeamScored: false }
          : p,
      ),
    };
    const left = handleParticipantChange(tampered, {
      type: "left",
      participantId: "eve",
    }).state;
    expect(left.teams.some((team) => team.id === teamAId)).toBe(false);
    expect(left.teams.map((team) => team.id)).toEqual([teamBId]);
    expect(getLeaderboard(left).secondaryEntries?.some((entry) => entry.id === "ada")).toBe(
      false,
    );
  });

  it("R13-A: intro-moderating GM is never credited at the podium", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, initial } = setup([ADA, BEN, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    // Ada switches to moderating during intro before the match starts.
    let state = handleParticipantChange(initial, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    const adaEntry = state.roster.find((p) => p.id === "ada");
    expect(adaEntry?.formerTeamId).toBeUndefined();
    expect(adaEntry?.formerTeamScored).toBe(false);

    // Eve joins during intro and gets a fresh Team A.
    state = handleParticipantChange(state, { type: "joined", participant: EVE }).state;
    const eveTeam = state.teams.find((team) => team.memberIds.includes("eve"));
    expect(eveTeam?.id).toBe(teamAId);

    state = noError(act(ctx, state, actorOf(MOD_GM), { type: "start_game" }));
    // Run the one-round match, scoring only Team A via Eve.
    let lastEffects: GameEffect[] | undefined;
    while (state.phase === "handoff") {
      const teamId = state.currentTeamId;
      state = beginTurn(ctx, state).state;
      if (teamId === teamAId) {
        state = noError(act(ctx, state, actorOf(MOD_GM), { type: "got_it" }));
      }
      state = noError(act(ctx, state, actorOf(MOD_GM), { type: "end_turn" }));
      const next = act(ctx, state, actorOf(MOD_GM), { type: "next_turn" });
      if (next.error) throw new Error(next.error);
      state = next.state;
      lastEffects = next.effects;
    }
    expect(state.phase).toBe("final_podium");
    expect(state.podium?.winnerLabel).toBe(TEAM_PRESETS[0].name);
    expect(getLeaderboard(state).secondaryEntries?.some((entry) => entry.id === "ada")).toBe(
      false,
    );
    const commit = (lastEffects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.some((s) => s.participantId === "ada")).toBe(false);
    expect(commit.result.standings.some((s) => s.participantId === "eve")).toBe(true);
  });

  it("R13-A: podium role toggle never merges an old ex-member into a recreated squad", () => {
    const { ctx, state, teamAId, teamBId } = startTwoSquadTwoRoundMatch();
    const fresh = retireBothSquadsAndJoinEveOnFreshTeamA(ctx, state, teamAId, teamBId);

    // Turn 3 (fresh Team A, Eve) scores 1, then the match finishes.
    let current = noError(act(ctx, fresh.state, actorOf(MOD_GM), { type: "next_turn" }));
    current = beginTurn(ctx, current).state;
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));
    expect(current.phase).toBe("final_podium");
    expect(current.teams.find((team) => team.id === teamAId)?.memberIds).toEqual(["eve"]);

    // Old ex-member toggles back to Playing on the podium — must not sneak into fresh Team A.
    const toggled = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(toggled.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    expect(toggled.teams.find((team) => team.id === teamAId)?.memberIds).toEqual(["eve"]);
    const adaTeam = toggled.teams.find((team) => team.memberIds.includes("ada"));
    expect(adaTeam?.id).not.toBe(teamAId);
    expect(adaTeam?.score).toBe(0);
    const commit = (act(ctx, toggled, actorOf(MOD_GM), { type: "end_game" }).effects ?? []).find(
      (e) => e.type === "commit_result",
    );
    expect(commit).toBeUndefined();
  });

  it("R13-B: pruning a dead +3 squad lets a surviving +2 squad win the Best Turn highlight", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      teamCount: 2,
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });
    // Team A scores +3, then Team B scores +2.
    let current = beginTurn(ctx, handoff).state;
    expect(current.currentTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    expect(current.bestTurnTeamId).toBe(teamAId);
    expect(current.bestTurnPoints).toBe(3);

    // Ada leaves -> her +3 squad is pruned.
    const left = handleParticipantChange(current, {
      type: "left",
      participantId: "ada",
    }).state;
    expect(left.teams.map((team) => team.id)).toEqual([teamBId]);

    const finished = noError(act(ctx, left, actorOf(MOD_GM), { type: "end_game" }));
    expect(finished.phase).toBe("final_podium");
    const bestTurn = finished.podium?.highlights.find((h) => h.label === "Best Turn");
    expect(bestTurn?.value).toBe(`${TEAM_PRESETS[1].name} (+2)`);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 14 regression fixes                                                   */
/* -------------------------------------------------------------------------- */

describe("Round 14 regressions", () => {
  it("R14-02: a real 0-point competitor survives Playing -> Moderating -> Playing at the podium", () => {
    const teamAId = TEAM_PRESETS[0].id;
    const teamBId = TEAM_PRESETS[1].id;
    const { ctx, handoff } = startGame([ADA, BEN, MOD_GM], {
      roundsPerTeam: 1,
      teamAssignments: { ada: teamAId, ben: teamBId },
    });

    // Turn 1 (Team A, Ada) ends scoreless; Ada moderates -> 0-pt Team A pruned.
    let current = beginTurn(ctx, handoff).state;
    expect(current.currentTeamId).toBe(teamAId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    current = handleParticipantChange(current, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    }).state;
    expect(current.teams.some((team) => team.id === teamAId)).toBe(false);
    expect(current.roster.find((p) => p.id === "ada")).toMatchObject({
      formerTeamId: teamAId,
      formerTeamScored: false,
    });

    // Turn 2 (Team B, Ben) scores 1 and the match finishes.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "next_turn" }));
    current = beginTurn(ctx, current).state;
    expect(current.currentTeamId).toBe(teamBId);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "got_it" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "end_turn" }));
    const finished = act(ctx, current, actorOf(MOD_GM), { type: "next_turn" });
    expect(finished.state.phase).toBe("final_podium");

    // Real 0-pt competitor toggles back to Playing -> pruned Team A restored at 0.
    const toggled = handleParticipantChange(finished.state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(toggled.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    expect(toggled.teams.find((team) => team.id === teamAId)).toMatchObject({
      memberIds: ["ada"],
      score: 0,
    });
    expect(
      getLeaderboard(toggled).secondaryEntries?.some((entry) => entry.id === "ada"),
    ).toBe(true);

    // Intro-only moderator stays excluded from the finished match.
    const gmToggled = handleParticipantChange(toggled, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(gmToggled.roster.find((p) => p.id === "gm-mod")?.competing).toBe(false);
    expect(gmToggled.playedParticipantIds).not.toContain("gm-mod");

    // A post-podium late joiner stays excluded even after flipping to Playing.
    let late = handleParticipantChange(gmToggled, {
      type: "joined",
      participant: EVE,
    }).state;
    expect(late.roster.find((p) => p.id === "eve")?.competing).toBe(false);
    late = handleParticipantChange(late, {
      type: "gm_changed",
      participantId: "eve",
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(late.roster.find((p) => p.id === "eve")?.competing).toBe(false);
    expect(late.playedParticipantIds).not.toContain("eve");
    expect(
      getLeaderboard(late).secondaryEntries?.some((entry) => entry.id === "eve"),
    ).toBe(false);
    // Ada is still credited on the podium.
    expect(
      getLeaderboard(late).secondaryEntries?.some((entry) => entry.id === "ada"),
    ).toBe(true);
  });
});
