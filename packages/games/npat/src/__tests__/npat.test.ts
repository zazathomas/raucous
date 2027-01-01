import type {
  ContentPackFull,
  ContentPackMeta,
  NpatCategory,
} from "@raucous/shared";
import { NpatCategorySchema, normalizeAnswer } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameParticipant,
  StateViewer,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type { NpatAction, NpatConfig, NpatView } from "../shared/index.js";
import {
  DEFAULT_NPAT_CONFIG,
  NPAT_ANSWER_MAX_LENGTH,
  NPAT_BUILTIN_PACK_IDS as SHARED_PACK_IDS,
  NPAT_DEFAULT_PACK_ID,
  NPAT_DUPLICATE_POINTS,
  NPAT_GAME_ID,
  NPAT_LETTERS,
  NPAT_LETTER_SPIN_MS,
  NPAT_MANIFEST,
  NPAT_UNIQUE_POINTS,
  NpatActionSchema,
  NpatConfigSchema,
  npatAnswerStartsWithLetter,
  npatPhaseLabel,
} from "../shared/index.js";
import {
  NPAT_BUILTIN_PACKS,
  NPAT_BUILTIN_PACK_IDS as SERVER_PACK_IDS,
  npatServerModule,
} from "../server/index.js";
import {
  NPAT_LETTER_SPIN_TIMER_ID,
  NPAT_REVIEW_TIMER_ID,
  NPAT_WRITING_TIMER_ID,
  createInitialState,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  projectState,
} from "../server/engine.js";
import type { NpatState } from "../server/engine.js";
import { npatClientModule } from "../client/index.js";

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

function participant(id: string, overrides: Partial<GameParticipant> = {}): GameParticipant {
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

const NAIJA_PACK = "builtin-npat-naija";
const CLASSIC_PACK = "builtin-npat-classic";
const PARTY_PACK = "builtin-npat-party";
const POP_PACK = "builtin-npat-pop";
const DIASPORA_PACK = "builtin-npat-diaspora";

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? NPAT_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-npat",
    roomCode: "NPAT",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(7),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<NpatConfig> = {}): NpatConfig {
  return NpatConfigSchema.parse({ ...DEFAULT_NPAT_CONFIG, ...partial });
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<NpatConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: NpatState; config: NpatConfig } {
  const ctx = makeCtx(participants, options);
  const config = parseConfig(configPartial);
  const result = createInitialState(ctx, config);
  return { ctx, state: result.state, config };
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

function act(ctx: GameContext, state: NpatState, actor: GameActor, action: NpatAction) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: NpatState, viewer: StateViewer): NpatView {
  return projectState(state, viewer);
}

function advance(
  ctx: GameContext,
  state: NpatState,
  actor: GameActor = actorOf(MOD_GM),
): NpatState {
  return noError(act(ctx, state, actor, { type: "advance_phase" }));
}

function startLetterSpin(
  participants: readonly GameParticipant[],
  configPartial: Partial<NpatConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: NpatState } {
  const started = start(participants, configPartial, options);
  const state = advance(started.ctx, started.state);
  return { ctx: started.ctx, state };
}

function startWriting(
  participants: readonly GameParticipant[],
  configPartial: Partial<NpatConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: NpatState } {
  const started = startLetterSpin(participants, configPartial, options);
  const state = advance(started.ctx, started.state);
  return { ctx: started.ctx, state };
}

function startReview(
  participants: readonly GameParticipant[],
  configPartial: Partial<NpatConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: NpatState } {
  const started = startWriting(participants, configPartial, options);
  const state = advance(started.ctx, started.state);
  return { ctx: started.ctx, state };
}

function categoryId(state: NpatState, index: number): string {
  const category = state.categories[index];
  if (!category) throw new Error(`Missing category at index ${index}`);
  return category.id;
}

function writeAnswers(
  ctx: GameContext,
  state: NpatState,
  p: GameParticipant,
  answers: Record<string, string>,
): NpatState {
  return noError(act(ctx, state, actorOf(p), { type: "update_answers", answers }));
}

function lockIn(
  ctx: GameContext,
  state: NpatState,
  p: GameParticipant,
  answers?: Record<string, string>,
): NpatState {
  return noError(
    act(ctx, state, actorOf(p), {
      type: "lock_in",
      ...(answers ? { answers } : {}),
    }),
  );
}

function customPack(
  id: string,
  items: ReadonlyArray<Partial<NpatCategory> & { label: string }>,
  options: { gameId?: string; title?: string } = {},
): ContentPackFull<NpatCategory> {
  const packed: NpatCategory[] = items.map((item, index) => ({
    id: item.id ?? `${id}-${index + 1}`,
    label: item.label,
    ...(item.placeholder ? { placeholder: item.placeholder } : {}),
    ...(item.hint ? { hint: item.hint } : {}),
  }));
  return {
    id,
    gameId: options.gameId ?? "npat",
    title: options.title ?? `Pack ${id}`,
    description: "Test pack",
    category: "Custom",
    isBuiltin: false,
    itemCount: packed.length,
    authorProfileId: null,
    authorName: null,
    createdAt: 1,
    updatedAt: 1,
    items: packed,
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Manifest, config & action schemas                                       */
/* -------------------------------------------------------------------------- */

describe("NPAT manifest & schemas", () => {
  it("exposes the exact required manifest contract", () => {
    expect(NPAT_MANIFEST).toEqual({
      id: "npat",
      name: "Name · Place · Animal · Thing",
      tagline: "Beat the clock on every letter — Naija, Classic, or custom columns",
      description:
        "The beloved notebook letter race, live on phones and TV. Fill every column starting with the spun letter, score 10 for unique gems or 5 for duplicates, and call Cap! on bogus answers.",
      icon: "list",
      accentColor: "#2D7A5E",
      minPlayers: 2,
      maxPlayers: 24,
      supportsLeaderboard: true,
      supportsTeams: false,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Every column has to start with the spun letter.",
        "Unique answers score 10 pts; shared duplicates score 5.",
        "Shout Cap! on a bogus answer and the room votes whether to strike it.",
      ],
    });
    expect(NPAT_GAME_ID).toBe("npat");
  });

  it("re-exports the shared contract from root, server and client entry points", () => {
    expect(rootExports.NPAT_GAME_ID).toBe("npat");
    expect(rootExports.NPAT_MANIFEST).toBe(NPAT_MANIFEST);
    expect(rootExports.DEFAULT_NPAT_CONFIG).toBe(DEFAULT_NPAT_CONFIG);
    expect(npatServerModule.manifest).toBe(NPAT_MANIFEST);
    expect(npatClientModule.manifest).toBe(NPAT_MANIFEST);
    expect(npatClientModule.defaultConfig).toEqual(DEFAULT_NPAT_CONFIG);
    expect(npatServerModule.defaultConfig).toBe(DEFAULT_NPAT_CONFIG);
    expect(SERVER_PACK_IDS).toEqual(SHARED_PACK_IDS);
    expect(SHARED_PACK_IDS).toEqual([
      NAIJA_PACK,
      CLASSIC_PACK,
      PARTY_PACK,
      POP_PACK,
      DIASPORA_PACK,
    ]);
  });

  it("applies documented default config values", () => {
    const parsed = NpatConfigSchema.parse({});
    expect(parsed).toEqual({
      packId: "builtin-npat-naija",
      roundCount: 5,
      writeSeconds: 45,
      reviewSeconds: 45,
      allowGroupVeto: true,
    });
    expect(DEFAULT_NPAT_CONFIG).toEqual(parsed);
    expect(NPAT_DEFAULT_PACK_ID).toBe("builtin-npat-naija");
  });

  it("rejects out-of-range config values", () => {
    expect(NpatConfigSchema.safeParse({ packId: "" }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ roundCount: 2 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ roundCount: 11 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ roundCount: 3.5 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ writeSeconds: 29 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ writeSeconds: 91 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ reviewSeconds: 29 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ reviewSeconds: 91 }).success).toBe(false);
    expect(NpatConfigSchema.safeParse({ roundCount: 3 }).success).toBe(true);
    expect(NpatConfigSchema.safeParse({ roundCount: 10 }).success).toBe(true);
    expect(NpatConfigSchema.safeParse({ writeSeconds: 30, reviewSeconds: 90 }).success).toBe(true);
  });

  it("parses every action type and rejects malformed actions", () => {
    const actions: NpatAction[] = [
      { type: "update_answers", answers: { a: "Ada" } },
      { type: "submit_answers", answers: { a: "Ada" } },
      { type: "lock_in" },
      { type: "lock_in", answers: { a: "Ada" } },
      { type: "flag_answer", targetParticipantId: "ben", categoryId: "naija-name" },
      { type: "vote_veto", targetParticipantId: "ben", categoryId: "naija-name", vote: "strike" },
      { type: "vote_veto", targetParticipantId: "ben", categoryId: "naija-name", vote: "keep" },
      { type: "gm_toggle_strike", targetParticipantId: "ben", categoryId: "naija-name" },
      { type: "advance_phase" },
      { type: "pause_timer" },
      { type: "resume_timer" },
      { type: "end_game" },
    ];
    for (const action of actions) {
      expect(NpatActionSchema.parse(action)).toEqual(action);
    }
    expect(NpatActionSchema.safeParse({ type: "update_answers" }).success).toBe(false);
    expect(NpatActionSchema.safeParse({ type: "update_answers", answers: { a: 1 } }).success).toBe(false);
    expect(
      NpatActionSchema.safeParse({
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: "x",
        vote: "cap",
      }).success,
    ).toBe(false);
    expect(
      NpatActionSchema.safeParse({ type: "flag_answer", targetParticipantId: "", categoryId: "x" })
        .success,
    ).toBe(false);
    expect(
      NpatActionSchema.safeParse({ type: "flag_answer", targetParticipantId: "ben", categoryId: "" })
        .success,
    ).toBe(false);
    expect(
      NpatActionSchema.safeParse({
        type: "gm_toggle_strike",
        targetParticipantId: "ben",
        categoryId: "",
      }).success,
    ).toBe(false);
    expect(NpatActionSchema.safeParse({ type: "shout" }).success).toBe(false);
  });

  it("uses the documented letter set and scoring constants", () => {
    expect(NPAT_LETTERS).toBe("ABCDEFGHIJKLMNOPRSTUWY");
    expect(NPAT_LETTERS).toHaveLength(22);
    for (const skipped of ["Q", "V", "X", "Z"]) {
      expect(NPAT_LETTERS.includes(skipped)).toBe(false);
    }
    expect(NPAT_LETTERS.includes("I")).toBe(true);
    expect(new Set(NPAT_LETTERS).size).toBe(NPAT_LETTERS.length);
    expect(NPAT_UNIQUE_POINTS).toBe(10);
    expect(NPAT_DUPLICATE_POINTS).toBe(5);
    expect(NPAT_LETTER_SPIN_MS).toBe(3000);
    expect(NPAT_ANSWER_MAX_LENGTH).toBeGreaterThan(10);
  });

  it("helpers check first alphanumeric letter and label phases", () => {
    expect(npatAnswerStartsWithLetter("Amala", "A")).toBe(true);
    expect(npatAnswerStartsWithLetter("  -amala!", "A")).toBe(true);
    expect(npatAnswerStartsWithLetter("Ọbà", "O")).toBe(true);
    expect(npatAnswerStartsWithLetter("Bola", "A")).toBe(false);
    expect(npatAnswerStartsWithLetter("   ", "A")).toBe(false);
    expect(npatAnswerStartsWithLetter("!!!", "A")).toBe(false);
    expect(npatAnswerStartsWithLetter("123 Ada", "A")).toBe(false);
    expect(npatAnswerStartsWithLetter("Ada", "")).toBe(false);
    expect(npatPhaseLabel("intro")).toBe("Getting Ready");
    expect(npatPhaseLabel("letter_spin")).toBe("Letter Reveal");
    expect(npatPhaseLabel("writing")).toBe("Writing Race");
    expect(npatPhaseLabel("review")).toBe("Cap! Review");
    expect(npatPhaseLabel("round_scores")).toBe("Round Scores");
    expect(npatPhaseLabel("final_podium")).toBe("Final Podium");
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Built-in packs                                                          */
/* -------------------------------------------------------------------------- */

describe("Built-in NPAT packs", () => {
  it("ships five curated packs with exact titles and column counts", () => {
    expect(NPAT_BUILTIN_PACKS).toHaveLength(5);
    expect(NPAT_BUILTIN_PACKS.map((p) => p.id)).toEqual([
      NAIJA_PACK,
      CLASSIC_PACK,
      PARTY_PACK,
      POP_PACK,
      DIASPORA_PACK,
    ]);
    expect(NPAT_BUILTIN_PACKS.map((p) => p.title)).toEqual([
      "Naija Mix — 5 Columns",
      "Classic 4 Columns",
      "Owambe Chaos — 6 Columns",
      "Pop Culture & Vibes — 5 Columns",
      "Afro-Diaspora Mix — 5 Columns",
    ]);
    expect(NPAT_BUILTIN_PACKS.map((p) => p.itemCount)).toEqual([5, 4, 6, 5, 5]);
    expect(NPAT_BUILTIN_PACKS.map((p) => p.items.length)).toEqual([5, 4, 6, 5, 5]);
  });

  it("tags built-in packs with their edition category", () => {
    expect(NPAT_BUILTIN_PACKS.map((p) => p.category)).toEqual([
      "Naija Edition",
      "Classic",
      "Naija Edition",
      "Global",
      "Naija Edition",
    ]);
    const editions = new Set(NPAT_BUILTIN_PACKS.map((p) => p.category));
    expect(editions.has("Naija Edition")).toBe(true);
    expect(editions.has("Classic")).toBe(true);
    expect(editions.has("Global")).toBe(true);
  });

  it("defines the exact columns and placeholders for the default Naija pack", () => {
    const pack = NPAT_BUILTIN_PACKS[0];
    expect(pack).toBeDefined();
    if (!pack) return;
    expect(pack.gameId).toBe("npat");
    expect(pack.isBuiltin).toBe(true);
    expect(pack.items.map((item) => item.label)).toEqual([
      "Nigerian Name",
      "Naija Place / City",
      "Naija Food / Drink",
      "Nigerian Artist / Celeb",
      "Everyday Thing",
    ]);
    expect(pack.items.map((item) => item.placeholder)).toEqual([
      "e.g. Chinedu, Amina, Tunde...",
      "e.g. Lekki, Enugu, Kano...",
      "e.g. Amala, Suya, Zobo...",
      "e.g. Asake, Burna, Funke...",
      "e.g. Danfo, Lantern, Fan...",
    ]);
  });

  it("defines the classic and owambe party columns", () => {
    const classic = NPAT_BUILTIN_PACKS[1];
    const party = NPAT_BUILTIN_PACKS[2];
    expect(classic?.items.map((item) => item.label)).toEqual(["Name", "Place", "Animal", "Thing"]);
    expect(party?.items.map((item) => item.label)).toEqual([
      "Nigerian Name",
      "Naija Food / Drink",
      "Afrobeats Artist / Song",
      "Lagos / Naija Place",
      "Animal",
      "Naija Slang / Excuse",
    ]);
  });

  it("defines the pop culture and afro-diaspora columns with crisp hints", () => {
    const pop = NPAT_BUILTIN_PACKS.find((p) => p.id === POP_PACK);
    const diaspora = NPAT_BUILTIN_PACKS.find((p) => p.id === DIASPORA_PACK);
    expect(pop?.items.map((item) => item.label)).toEqual([
      "Celebrity / Icon",
      "Movie or TV Show",
      "Song or Artist",
      "Food or Drink",
      "Brand or App",
    ]);
    expect(diaspora?.items.map((item) => item.label)).toEqual([
      "Naija / African Name",
      "City or Neighbourhood",
      "Afrobeats / Nollywood",
      "Local Dish or Snack",
      "Slang or Everyday Thing",
    ]);
    for (const pack of [pop, diaspora]) {
      expect(pack).toBeDefined();
      for (const item of pack!.items) {
        expect(item.placeholder?.trim().length).toBeGreaterThan(0);
        expect(item.hint?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("validates every category item and keeps preset, pack and category ids/labels unique", () => {
    const seenPackIds = new Set<string>();
    const seenCategoryIds = new Set<string>();
    for (const pack of NPAT_BUILTIN_PACKS) {
      expect(pack.gameId).toBe("npat");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.authorName).toBe("Raucous Curated");
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.title.trim().length).toBeGreaterThan(0);
      expect(pack.description.trim().length).toBeGreaterThan(0);
      expect(pack.category.trim().length).toBeGreaterThan(0);
      expect(seenPackIds.has(pack.id)).toBe(false);
      seenPackIds.add(pack.id);

      const seenLabels = new Set<string>();
      const seenPlaceholders = new Set<string>();
      const seenHints = new Set<string>();
      for (const item of pack.items) {
        expect(NpatCategorySchema.safeParse(item).success).toBe(true);
        expect(item.label.trim().length).toBeGreaterThan(0);
        expect(item.id.trim().length).toBeGreaterThan(0);
        expect(seenCategoryIds.has(item.id)).toBe(false);
        seenCategoryIds.add(item.id);

        const normalizedLabel = item.label.trim().toLowerCase().replace(/\s+/g, " ");
        expect(seenLabels.has(normalizedLabel)).toBe(false);
        seenLabels.add(normalizedLabel);

        const normalizedPlaceholder = item.placeholder?.trim().toLowerCase() ?? "";
        if (normalizedPlaceholder.length > 0) {
          expect(seenPlaceholders.has(normalizedPlaceholder)).toBe(false);
          seenPlaceholders.add(normalizedPlaceholder);
        }
        const normalizedHint = item.hint?.trim().toLowerCase() ?? "";
        if (normalizedHint.length > 0) {
          expect(seenHints.has(normalizedHint)).toBe(false);
          seenHints.add(normalizedHint);
        }
      }
    }
    expect(seenPackIds.size).toBe(NPAT_BUILTIN_PACKS.length);
    expect([...seenPackIds]).toEqual([...SHARED_PACK_IDS]);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Initial state, intro & pack loading                                     */
/* -------------------------------------------------------------------------- */

describe("createInitialState & intro", () => {
  it("starts in intro with the selected pack and competing roster", () => {
    const { state } = start([ADA, BEN, CY, MOD_GM, PLAY_GM], {
      packId: NAIJA_PACK,
      roundCount: 3,
    });

    expect(state.phase).toBe("intro");
    expect(state.roundIndex).toBe(0);
    expect(state.totalRounds).toBe(3);
    expect(state.currentLetter).toBeNull();
    expect(state.paused).toBe(false);
    expect(state.categories.map((c) => c.label)).toEqual([
      "Nigerian Name",
      "Naija Place / City",
      "Naija Food / Drink",
      "Nigerian Artist / Celeb",
      "Everyday Thing",
    ]);
    expect(state.packTitle).toBe("Naija Mix — 5 Columns");

    const view = viewOf(state, viewerOf(ADA));
    expect(view.phase).toBe("intro");
    expect(view.roundNumber).toBe(1);
    expect(view.totalRounds).toBe(3);
    expect(view.roundLetter).toBeNull();
    expect(view.myAnswers).toBeNull();
    expect(view.reviewBoard).toBeNull();
    expect(view.podium).toBeNull();
    expect(view.standings.map((s) => s.participantId)).toEqual(["ada", "ben", "cy", "gm-play"]);
    expect(view.standings.every((s) => s.score === 0)).toBe(true);
    expect(view.connectedCompetitorCount).toBe(4);
    expect(view.isCompeting).toBe(true);
    expect(view.canWrite).toBe(false);
    expect(view.canAdvancePhase).toBe(false);
    expect(view.canActAsGm).toBe(false);
  });

  it("loads the classic and party packs from the built-in provider", () => {
    const classic = start([ADA, BEN], { packId: CLASSIC_PACK });
    expect(classic.state.categories.map((c) => c.label)).toEqual([
      "Name",
      "Place",
      "Animal",
      "Thing",
    ]);
    const party = start([ADA, BEN], { packId: PARTY_PACK });
    expect(party.state.categories.map((c) => c.label)).toEqual([
      "Nigerian Name",
      "Naija Food / Drink",
      "Afrobeats Artist / Song",
      "Lagos / Naija Place",
      "Animal",
      "Naija Slang / Excuse",
    ]);
  });

  it("loads a custom pack, skipping malformed and duplicate categories", () => {
    const messy: ContentPackFull<NpatCategory> = {
      ...customPack("custom-sheet", [
        { id: "fruit", label: "Fruit", placeholder: "e.g. Apple" },
        { id: "city", label: "City" },
      ]),
      itemCount: 4,
      items: [
        { id: "fruit", label: "Fruit", placeholder: "e.g. Apple" },
        { id: "fruit", label: "Duplicate Fruit" },
        { id: "city", label: "City" },
        { id: "bad", label: "" },
      ],
    };
    const { state } = start([ADA, BEN], { packId: "custom-sheet" }, { packs: [messy] });
    expect(state.packId).toBe("custom-sheet");
    expect(state.categories.map((c) => c.id)).toEqual(["fruit", "city"]);
    expect(state.categories[0]?.placeholder).toBe("e.g. Apple");
  });

  it("falls back to a playable built-in pack when the requested pack is unknown or empty", () => {
    const emptyPack: ContentPackFull<NpatCategory> = {
      ...customPack("empty-pack", []),
      items: [{ id: "", label: "   " } as unknown as NpatCategory],
      itemCount: 1,
    };
    const { state } = start([ADA, BEN], { packId: "does-not-exist" }, { packs: [emptyPack] });
    expect(state.packId).toBe(NAIJA_PACK);
    expect(state.categories.length).toBe(5);
  });

  it("falls back when a pack belongs to a different gameId", () => {
    const wrongGame = customPack("wrong-game", [{ id: "x", label: "Thing" }], {
      gameId: "trivia",
    });
    const { state } = start([ADA, BEN], { packId: "wrong-game" }, { packs: [wrongGame] });
    expect(state.packId).toBe(NAIJA_PACK);
  });

  it("falls back to the first listed valid pack when the requested id is missing", () => {
    const custom = customPack("listed-only", [
      { id: "a", label: "Alpha" },
      { id: "b", label: "Beta" },
    ]);
    const { state } = start([ADA, BEN], { packId: "some-custom" }, { packs: [custom] });
    expect(state.packId).toBe("listed-only");
    expect(state.categories.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Phase progression, timers & pause/resume                                */
/* -------------------------------------------------------------------------- */

describe("Phase flow, timers and GM controls", () => {
  it("runs intro → letter_spin → writing → review → round_scores → final_podium", () => {
    const { ctx, state: initial } = start([ADA, BEN], {
      roundCount: 3,
      writeSeconds: 30,
      reviewSeconds: 40,
    });
    expect(initial.phase).toBe("intro");

    const spinResult = act(ctx, initial, actorOf(MOD_GM), { type: "advance_phase" });
    expect(spinResult.error).toBeUndefined();
    const spin = spinResult.state;
    expect(spin.phase).toBe("letter_spin");
    expect(spin.currentLetter).not.toBeNull();
    expect(NPAT_LETTERS.includes(spin.currentLetter ?? "")).toBe(true);
    expect(spinResult.effects).toContainEqual({
      type: "schedule_timer",
      timerId: NPAT_LETTER_SPIN_TIMER_ID,
      durationMs: 3000,
      label: "Letter reveal",
    });
    expect(spinResult.effects).toEqual(
      expect.arrayContaining([
        { type: "clear_all_timers" },
        { type: "cue_sound", cue: "turn_start" },
      ]),
    );
    const spinView = viewOf(spin, viewerOf(ADA));
    expect(spinView.phase).toBe("letter_spin");
    expect(spinView.roundLetter).toBe(spin.currentLetter);
    expect(spinView.canWrite).toBe(false);
    expect(spinView.reviewBoard).toBeNull();

    const writeResult = act(ctx, spin, actorOf(MOD_GM), { type: "advance_phase" });
    expect(writeResult.error).toBeUndefined();
    const writing = writeResult.state;
    expect(writing.phase).toBe("writing");
    expect(writing.paused).toBe(false);
    expect(writeResult.effects).toContainEqual({
      type: "schedule_timer",
      timerId: NPAT_WRITING_TIMER_ID,
      durationMs: 30_000,
      label: "Writing timer",
    });
    expect(writeResult.effects).toContainEqual({
      type: "clear_timer",
      timerId: NPAT_LETTER_SPIN_TIMER_ID,
    });
    expect(viewOf(writing, viewerOf(ADA)).canWrite).toBe(true);

    const reviewResult = act(ctx, writing, actorOf(MOD_GM), { type: "advance_phase" });
    expect(reviewResult.error).toBeUndefined();
    const review = reviewResult.state;
    expect(review.phase).toBe("review");
    expect(reviewResult.effects).toContainEqual({
      type: "schedule_timer",
      timerId: NPAT_REVIEW_TIMER_ID,
      durationMs: 40_000,
      label: "Review timer",
    });
    expect(viewOf(review, viewerOf(ADA)).reviewBoard).not.toBeNull();

    const scoreResult = act(ctx, review, actorOf(MOD_GM), { type: "advance_phase" });
    expect(scoreResult.error).toBeUndefined();
    const scored = scoreResult.state;
    expect(scored.phase).toBe("round_scores");
    expect(scored.roundsScored).toBe(1);
    expect(scoreResult.effects).toContainEqual({
      type: "clear_timer",
      timerId: NPAT_REVIEW_TIMER_ID,
    });
    const scoredView = viewOf(scored, viewerOf(ADA));
    expect(scoredView.roundScores).toHaveLength(2);
    expect(scoredView.reviewBoard).not.toBeNull();

    const nextResult = act(ctx, scored, actorOf(MOD_GM), { type: "advance_phase" });
    expect(nextResult.error).toBeUndefined();
    const secondSpin = nextResult.state;
    expect(secondSpin.phase).toBe("letter_spin");
    expect(secondSpin.roundIndex).toBe(1);
    expect(secondSpin.currentLetter).not.toBe(spin.currentLetter);
    expect(secondSpin.answersByParticipant).toEqual({});
    expect(secondSpin.vetoes).toEqual({});

    let current = secondSpin;
    for (let round = 2; round <= 3; round += 1) {
      current = advance(ctx, current);
      current = advance(ctx, current);
      current = advance(ctx, current);
      if (round < 3) {
        current = advance(ctx, current);
      }
    }
    expect(current.phase).toBe("round_scores");
    const finalResult = act(ctx, current, actorOf(MOD_GM), { type: "advance_phase" });
    expect(finalResult.error).toBeUndefined();
    const finalState = finalResult.state;
    expect(finalState.phase).toBe("final_podium");
    expect(isFinished(finalState)).toBe(true);
    expect(finalResult.effects).toContainEqual({ type: "clear_all_timers" });
    expect(finalResult.effects).toContainEqual({ type: "cue_sound", cue: "fanfare" });
    const commit = finalResult.effects?.find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("npat");
      expect(commit.result.standings).toHaveLength(2);
    }
    expect(viewOf(finalState, viewerOf(ADA)).podium).not.toBeNull();
    expect(act(ctx, finalState, actorOf(MOD_GM), { type: "advance_phase" }).error).toBeDefined();
  });

  it("ignores advance_phase carrying a stale expectedPhase so double-taps never cascade phases", () => {
    const { ctx, state: initial } = start([ADA, BEN], {
      roundCount: 3,
      writeSeconds: 30,
      reviewSeconds: 30,
    });
    expect(initial.phase).toBe("intro");

    // A stale tap from a phase we are not in is a safe no-op.
    const stale = act(ctx, initial, actorOf(MOD_GM), {
      type: "advance_phase",
      expectedPhase: "writing",
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(initial);
    expect(stale.state.phase).toBe("intro");

    // Matching phase advances into the letter spin.
    const spin = noError(
      act(ctx, initial, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "intro" }),
    );
    expect(spin.phase).toBe("letter_spin");

    // A double-tap still carrying "intro" cannot skip letter_spin straight into writing.
    const doubleTap = act(ctx, spin, actorOf(MOD_GM), {
      type: "advance_phase",
      expectedPhase: "intro",
    });
    expect(doubleTap.error).toBeUndefined();
    expect(doubleTap.state).toBe(spin);
    expect(doubleTap.state.phase).toBe("letter_spin");

    // Timer race: the letter-spin timer advances to writing, then a stale tap is dropped.
    const written = noError(handleTimer(spin, NPAT_LETTER_SPIN_TIMER_ID));
    expect(written.phase).toBe("writing");
    const lateTap = act(ctx, written, actorOf(MOD_GM), {
      type: "advance_phase",
      expectedPhase: "letter_spin",
    });
    expect(lateTap.error).toBeUndefined();
    expect(lateTap.state).toBe(written);
    expect(lateTap.state.phase).toBe("writing");

    // Matching phases still walk cleanly through review and scores.
    const review = noError(
      act(ctx, written, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "writing" }),
    );
    expect(review.phase).toBe("review");
    const scored = noError(
      act(ctx, review, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "review" }),
    );
    expect(scored.phase).toBe("round_scores");

    // A stale review tap during round_scores cannot start the next round.
    const staleScoreTap = act(ctx, scored, actorOf(MOD_GM), {
      type: "advance_phase",
      expectedPhase: "review",
    });
    expect(staleScoreTap.error).toBeUndefined();
    expect(staleScoreTap.state).toBe(scored);
    expect(staleScoreTap.state.phase).toBe("round_scores");

    const nextRound = noError(
      act(ctx, scored, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "round_scores" }),
    );
    expect(nextRound.phase).toBe("letter_spin");
  });

  it("advances automatically when timers expire, and pauses block expiry", () => {
    const { ctx, state } = startWriting([ADA, BEN], { writeSeconds: 35, reviewSeconds: 45 });
    expect(handleTimer(state, "nope").state).toBe(state);

    const pauseResult = act(ctx, state, actorOf(MOD_GM), { type: "pause_timer" });
    expect(pauseResult.error).toBeUndefined();
    expect(pauseResult.effects).toEqual([
      { type: "pause_timer", timerId: NPAT_WRITING_TIMER_ID },
    ]);
    const paused = pauseResult.state;
    expect(paused.paused).toBe(true);
    expect(handleTimer(paused, NPAT_WRITING_TIMER_ID).state).toBe(paused);
    expect(act(ctx, paused, actorOf(MOD_GM), { type: "pause_timer" }).error).toBeDefined();
    expect(act(ctx, paused, actorOf(ADA), { type: "resume_timer" }).error).toBeDefined();

    const resumeResult = act(ctx, paused, actorOf(MOD_GM), { type: "resume_timer" });
    expect(resumeResult.error).toBeUndefined();
    expect(resumeResult.effects).toEqual([
      { type: "resume_timer", timerId: NPAT_WRITING_TIMER_ID },
    ]);
    expect(resumeResult.state.paused).toBe(false);
    expect(act(ctx, resumeResult.state, actorOf(MOD_GM), { type: "resume_timer" }).error).toBeDefined();

    const reviewTimeout = handleTimer(resumeResult.state, NPAT_WRITING_TIMER_ID);
    expect(reviewTimeout.state.phase).toBe("review");
    expect(reviewTimeout.effects).toContainEqual({
      type: "schedule_timer",
      timerId: NPAT_REVIEW_TIMER_ID,
      durationMs: 45_000,
      label: "Review timer",
    });

    const scoreTimeout = handleTimer(reviewTimeout.state, NPAT_REVIEW_TIMER_ID);
    expect(scoreTimeout.state.phase).toBe("round_scores");
    expect(scoreTimeout.state.roundsScored).toBe(1);

    const spin = startLetterSpin([ADA, BEN], { writeSeconds: 50 });
    const writing = handleTimer(spin.state, NPAT_LETTER_SPIN_TIMER_ID);
    expect(writing.state.phase).toBe("writing");
    expect(writing.effects).toContainEqual({
      type: "schedule_timer",
      timerId: NPAT_WRITING_TIMER_ID,
      durationMs: 50_000,
      label: "Writing timer",
    });
  });

  it("honours host pause during writing: edits, lock-ins and auto-advance stay frozen", () => {
    const { ctx, state } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const nameCat = categoryId(state, 0);
    const paused = noError(act(ctx, state, actorOf(MOD_GM), { type: "pause_timer" }));
    expect(paused.paused).toBe(true);
    expect(viewOf(paused, viewerOf(ADA)).canWrite).toBe(false);
    expect(viewOf(paused, viewerOf(ADA)).canLockIn).toBe(false);
    expect(
      act(ctx, paused, actorOf(ADA), { type: "update_answers", answers: { [nameCat]: "Ada" } }).error,
    ).toBeTruthy();
    expect(
      act(ctx, paused, actorOf(ADA), { type: "lock_in", answers: { [nameCat]: "Ada" } }).error,
    ).toBeTruthy();
    // A disconnect while paused must not auto-open review or clear the pause.
    const afterDisconnect = noError(
      handleParticipantChange(ctx, paused, { type: "disconnected", participantId: "ben" }),
    );
    expect(afterDisconnect.phase).toBe("writing");
    expect(afterDisconnect.paused).toBe(true);
    // Resuming unfreezes writing; locking in the remaining connected competitor opens review.
    const resumed = noError(act(ctx, afterDisconnect, actorOf(MOD_GM), { type: "resume_timer" }));
    const reviewed = noError(
      act(ctx, resumed, actorOf(ADA), { type: "lock_in", answers: { [nameCat]: "Ada" } }),
    );
    expect(reviewed.phase).toBe("review");
    expect(reviewed.paused).toBe(false);
  });

  it("honours host pause during review: Cap! challenges and veto votes stay frozen", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let current = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    current = writeAnswers(ctx, current, BEN, { [nameCat]: `${letter}mara` });
    current = writeAnswers(ctx, current, CY, { [nameCat]: `${letter}mba` });
    const review = advance(ctx, current);
    expect(review.phase).toBe("review");

    const paused = noError(act(ctx, review, actorOf(MOD_GM), { type: "pause_timer" }));
    expect(paused.paused).toBe(true);
    expect(viewOf(paused, viewerOf(ADA)).canFlag).toBe(false);
    expect(viewOf(paused, viewerOf(ADA)).canVoteVeto).toBe(false);
    expect(
      act(ctx, paused, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }).error,
    ).toBeTruthy();

    const resumed = noError(act(ctx, paused, actorOf(MOD_GM), { type: "resume_timer" }));
    const flagged = noError(
      act(ctx, resumed, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }),
    );
    const pausedAgain = noError(act(ctx, flagged, actorOf(MOD_GM), { type: "pause_timer" }));
    expect(
      act(ctx, pausedAgain, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "strike",
      }).error,
    ).toBeTruthy();
  });

  it("rejects wrong-phase and non-GM timer/advance actions", () => {
    const { ctx, state } = start([ADA, BEN]);
    for (const action of [
      { type: "advance_phase" },
      { type: "pause_timer" },
      { type: "resume_timer" },
      { type: "end_game" },
    ] as NpatAction[]) {
      expect(act(ctx, state, actorOf(ADA), action).error).toBeDefined();
    }
    expect(act(ctx, state, actorOf(MOD_GM), { type: "pause_timer" }).error).toBeDefined();
    expect(act(ctx, state, actorOf(MOD_GM), { type: "resume_timer" }).error).toBeDefined();

    const spin = advance(ctx, state, actorOf(PLAY_GM));
    expect(spin.phase).toBe("letter_spin");
    expect(act(ctx, spin, actorOf(PLAY_GM), { type: "pause_timer" }).state.paused).toBe(true);
  });

  it("end_game ends immediately, commits once, and rejects repeat calls", () => {
    const { ctx, state } = startReview([ADA, BEN, MOD_GM], { roundCount: 5 });
    const ended = act(ctx, state, actorOf(MOD_GM), { type: "end_game" });
    expect(ended.error).toBeUndefined();
    expect(ended.state.phase).toBe("final_podium");
    expect(ended.state.committed).toBe(true);
    expect(ended.effects).toContainEqual({ type: "clear_all_timers" });
    const commits = ended.effects?.filter((effect) => effect.type === "commit_result") ?? [];
    expect(commits).toHaveLength(1);
    expect(act(ctx, ended.state, actorOf(MOD_GM), { type: "end_game" }).error).toBeDefined();
    expect(act(ctx, ended.state, actorOf(MOD_GM), { type: "advance_phase" }).error).toBeDefined();
  });

  it("end_game during review scores the reviewed round before finishing and committing", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, MOD_GM], { roundCount: 4 });
    const letter = writing.currentLetter ?? "A";
    const nameCat = categoryId(writing, 0);
    const placeCat = categoryId(writing, 1);

    // Ada writes two unique valid answers; Ben duplicates the place answer.
    let state = writeAnswers(ctx, writing, ADA, {
      [nameCat]: `${letter}mara`,
      [placeCat]: `${letter}buja`,
    });
    state = writeAnswers(ctx, state, BEN, {
      [nameCat]: "",
      [placeCat]: `${letter}buja`,
    });
    // Advance to review (answers visible on board, not yet locked into round_scores).
    state = act(ctx, state, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "writing" }).state;
    expect(state.phase).toBe("review");
    expect(state.roundsScored).toBe(0);

    // GM hits End game directly from review -> must score the reviewed round (Ada=15, Ben=5).
    const ended = act(ctx, state, actorOf(MOD_GM), { type: "end_game" });
    expect(ended.error).toBeUndefined();
    expect(ended.state.phase).toBe("final_podium");
    expect(ended.state.roundsScored).toBe(1);
    expect(ended.state.participantScores[ADA.id]).toBe(15);
    expect(ended.state.participantScores[BEN.id]).toBe(5);
    expect(ended.state.podium?.winnerLabel).toBe(ADA.nickname);
    const commit = ended.effects?.find((effect) => effect.type === "commit_result");
    expect(commit?.type).toBe("commit_result");
    if (commit?.type === "commit_result") {
      expect(commit.result.standings).toEqual([
        { participantId: ADA.id, rawScore: 15, rank: 1 },
        { participantId: BEN.id, rawScore: 5, rank: 2 },
      ]);
    }
  });

  it("end_game during round_scores does not double-score the already-scored round", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, MOD_GM], { roundCount: 4 });
    const letter = writing.currentLetter ?? "A";
    const nameCat = categoryId(writing, 0);

    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}mara` });
    state = act(ctx, state, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "writing" }).state;
    state = act(ctx, state, actorOf(MOD_GM), { type: "advance_phase", expectedPhase: "review" }).state;
    expect(state.phase).toBe("round_scores");
    expect(state.participantScores[ADA.id]).toBe(10);

    const ended = act(ctx, state, actorOf(MOD_GM), { type: "end_game" });
    expect(ended.state.roundsScored).toBe(1);
    expect(ended.state.participantScores[ADA.id]).toBe(10);
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Writing, locking & scoring                                              */
/* -------------------------------------------------------------------------- */

describe("Writing, lock-in and auto-scoring", () => {
  it("keeps secrets isolated while writing and only shows the viewer's own answers", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY, MOD_GM, PLAY_GM], {
      packId: NAIJA_PACK,
    });
    const nameCat = categoryId(writing, 0);
    const placeCat = categoryId(writing, 1);

    let state = writeAnswers(ctx, writing, ADA, {
      [nameCat]: "Amara",
      [placeCat]: "Aba",
    });
    state = writeAnswers(ctx, state, BEN, {
      [nameCat]: "Aminu",
      [placeCat]: "Abuja",
    });
    state = writeAnswers(ctx, state, PLAY_GM, {
      [nameCat]: "Ayo",
      [placeCat]: "Akure",
    });

    const adaView = viewOf(state, viewerOf(ADA));
    const benView = viewOf(state, viewerOf(BEN));
    const playGmView = viewOf(state, viewerOf(PLAY_GM));
    const modGmView = viewOf(state, viewerOf(MOD_GM));
    const stageView = viewOf(state, STAGE_VIEWER);

    expect(adaView.myAnswers).toMatchObject({ [nameCat]: "Amara", [placeCat]: "Aba" });
    expect(benView.myAnswers).toMatchObject({ [nameCat]: "Aminu", [placeCat]: "Abuja" });
    expect(playGmView.myAnswers).toMatchObject({ [nameCat]: "Ayo", [placeCat]: "Akure" });

    for (const view of [adaView, benView, playGmView, modGmView, stageView]) {
      expect(view.phase).toBe("writing");
      expect(view.reviewBoard).toBeNull();
      expect(view.vetoCases).toEqual([]);
      expect(view.submittedIds).toEqual(["ada", "ben", "gm-play"]);
      expect(view.submittedCount).toBe(3);
      expect(view.lockedInIds).toEqual([]);
      expect(view.lockedInCount).toBe(0);
      expect(view.allLockedIn).toBe(false);
    }

    const adaJson = JSON.stringify(adaView);
    expect(adaJson).not.toContain("Aminu");
    expect(adaJson).not.toContain("Abuja");
    expect(adaJson).not.toContain("Ayo");
    expect(adaJson).not.toContain("Akure");

    const benJson = JSON.stringify(benView);
    expect(benJson).not.toContain("Amara");
    expect(benJson).not.toContain("Aba");
    expect(benJson).not.toContain("Ayo");

    const playGmJson = JSON.stringify(playGmView);
    expect(playGmJson).not.toContain("Amara");
    expect(playGmJson).not.toContain("Aminu");
    expect(playGmView.isModerating).toBe(false);
    expect(playGmView.moderatorAnswers).toBeNull();

    const stageJson = JSON.stringify(stageView);
    expect(stageView.myAnswers).toBeNull();
    expect(stageView.moderatorAnswers).toBeNull();
    expect(stageView.isCompeting).toBe(false);
    expect(stageView.canWrite).toBe(false);
    expect(stageJson).not.toContain("Amara");
    expect(stageJson).not.toContain("Aminu");
    expect(stageJson).not.toContain("Ayo");

    expect(modGmView.isModerating).toBe(true);
    expect(modGmView.isCompeting).toBe(false);
    expect(modGmView.myAnswers).toBeNull();
    expect(modGmView.moderatorAnswers).not.toBeNull();
    expect(modGmView.moderatorAnswers?.map((row) => row.participantId)).toEqual([
      "ada",
      "ben",
      "cy",
      "gm-play",
    ]);
    const modCy = modGmView.moderatorAnswers?.find((row) => row.participantId === "cy");
    expect(modCy?.submitted).toBe(false);
    const modAda = modGmView.moderatorAnswers?.find((row) => row.participantId === "ada");
    expect(modAda?.answers[nameCat]).toBe("Amara");
    expect(modAda?.submitted).toBe(true);
    expect(modAda?.lockedIn).toBe(false);
    expect(modGmView.moderatorAnswers?.some((row) => row.participantId === "gm-mod")).toBe(false);
  });

  it("supports update_answers, submit_answers and lock_in with proper guards", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, MOD_GM]);
    const nameCat = categoryId(writing, 0);

    expect(
      act(ctx, writing, actorOf(MOD_GM), {
        type: "update_answers",
        answers: { [nameCat]: "Ada" },
      }).error,
    ).toBeDefined();
    expect(act(ctx, writing, actorOf(MOD_GM), { type: "lock_in" }).error).toBeDefined();

    const submitted = noError(
      act(ctx, writing, actorOf(ADA), {
        type: "submit_answers",
        answers: { [nameCat]: "  Ada  " },
      }),
    );
    expect(submitted.phase).toBe("writing");
    // Raw drafts keep spacing during auto-save so multi-word answers aren't mangled.
    expect(viewOf(submitted, viewerOf(ADA)).myAnswers?.[nameCat]).toBe("  Ada  ");
    expect(viewOf(submitted, viewerOf(ADA)).myLockedIn).toBe(false);
    expect(viewOf(submitted, viewerOf(ADA)).submittedIds).toEqual(["ada"]);
    expect(viewOf(submitted, viewerOf(ADA)).lockedInIds).toEqual([]);

    const updated = writeAnswers(ctx, submitted, ADA, {
      "not-a-category": "ignored",
      "naija-place": "  Aba  ",
    });
    const adaView = viewOf(updated, viewerOf(ADA));
    expect(adaView.myAnswers?.[nameCat]).toBe("  Ada  ");
    expect(adaView.myAnswers?.["naija-place"]).toBe("  Aba  ");
    expect(adaView.myAnswers?.["not-a-category"]).toBeUndefined();

    const longAnswer = "A".repeat(NPAT_ANSWER_MAX_LENGTH + 25);
    const capped = writeAnswers(ctx, updated, BEN, { [nameCat]: longAnswer });
    expect(viewOf(capped, viewerOf(BEN)).myAnswers?.[nameCat]).toHaveLength(NPAT_ANSWER_MAX_LENGTH);

    const locked = lockIn(ctx, capped, ADA);
    expect(locked.phase).toBe("writing");
    expect(viewOf(locked, viewerOf(ADA)).myLockedIn).toBe(true);
    // Lock-in is the canonical trim point.
    expect(viewOf(locked, viewerOf(ADA)).myAnswers?.["naija-place"]).toBe("Aba");
    expect(viewOf(locked, viewerOf(ADA)).lockedInIds).toEqual(["ada"]);
    expect(
      act(ctx, locked, actorOf(ADA), { type: "update_answers", answers: { [nameCat]: "Changed" } })
        .error,
    ).toBeDefined();
    expect(act(ctx, locked, actorOf(ADA), { type: "lock_in" }).error).toBeDefined();

    const review = advance(ctx, locked);
    expect(review.phase).toBe("review");
    expect(
      act(ctx, review, actorOf(BEN), { type: "update_answers", answers: { [nameCat]: "Ben" } }).error,
    ).toBeDefined();
    expect(act(ctx, review, actorOf(BEN), { type: "lock_in" }).error).toBeDefined();
  });

  it("rejects writing from disconnected or non-competing participants", () => {
    const disconnected = participant("dis", { connected: false, nickname: "Dis" });
    const { ctx, state: writing } = startWriting([ADA, disconnected, MOD_GM]);
    const nameCat = categoryId(writing, 0);
    expect(
      act(ctx, writing, actorOf(disconnected), {
        type: "update_answers",
        answers: { [nameCat]: "Ada" },
      }).error,
    ).toBeDefined();
    expect(act(ctx, writing, actorOf(disconnected), { type: "lock_in" }).error).toBeDefined();
  });

  it("advances to review as soon as every connected competitor locks in", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { reviewSeconds: 40 });
    const nameCat = categoryId(writing, 0);

    const afterAda = lockIn(ctx, writing, ADA, { [nameCat]: "Ada" });
    expect(afterAda.phase).toBe("writing");
    expect(viewOf(afterAda, viewerOf(BEN)).allLockedIn).toBe(false);

    const result = act(ctx, afterAda, actorOf(BEN), {
      type: "lock_in",
      answers: { [nameCat]: "Bola" },
    });
    expect(result.error).toBeUndefined();
    expect(result.state.phase).toBe("review");
    expect(result.effects).toContainEqual({
      type: "schedule_timer",
      timerId: NPAT_REVIEW_TIMER_ID,
      durationMs: 40_000,
      label: "Review timer",
    });
  });

  it("scores 10 for unique valid answers, 5 for duplicates and 0 for wrong letter or blanks", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY], {
      packId: CLASSIC_PACK,
      writeSeconds: 45,
    });
    const letter = (writing.currentLetter ?? "A").toLowerCase();
    const other = letter === "b" ? "c" : "b";
    const cName = categoryId(writing, 0);
    const cPlace = categoryId(writing, 1);
    const cAnimal = categoryId(writing, 2);
    const cThing = categoryId(writing, 3);

    let state = writeAnswers(ctx, writing, ADA, {
      [cName]: `${letter}da`,
      [cPlace]: `${letter}gos`,
      [cAnimal]: `${other}aboon`,
      [cThing]: "",
    });
    state = writeAnswers(ctx, state, BEN, {
      [cName]: `${letter}ola`,
      [cPlace]: `  ${letter.toUpperCase()}GOS! `,
      [cAnimal]: `${letter}ntelope`,
      [cThing]: "   ",
    });
    state = writeAnswers(ctx, state, CY, {
      [cName]: `  ${letter.toUpperCase()}DA! `,
      [cPlace]: `${other}place`,
      [cAnimal]: `${other}animal`,
      [cThing]: "",
    });

    const review = advance(ctx, state);
    expect(review.phase).toBe("review");
    const board = viewOf(review, viewerOf(ADA)).reviewBoard;
    expect(board).not.toBeNull();
    const nameRows = board?.categories[0]?.answers ?? [];
    const placeRows = board?.categories[1]?.answers ?? [];
    const animalRows = board?.categories[2]?.answers ?? [];

    const adaName = nameRows.find((r) => r.participantId === "ada");
    const benName = nameRows.find((r) => r.participantId === "ben");
    const cyName = nameRows.find((r) => r.participantId === "cy");
    expect(adaName?.normalized).toBe(normalizeAnswer(adaName?.raw ?? ""));
    expect(adaName?.unique).toBe(false);
    expect(adaName?.duplicateCount).toBe(2);
    expect(adaName?.points).toBe(5);
    expect(cyName?.points).toBe(5);
    expect(benName?.unique).toBe(true);
    expect(benName?.duplicateCount).toBe(1);
    expect(benName?.points).toBe(10);

    const adaPlace = placeRows.find((r) => r.participantId === "ada");
    const benPlace = placeRows.find((r) => r.participantId === "ben");
    const cyPlace = placeRows.find((r) => r.participantId === "cy");
    expect(adaPlace?.points).toBe(5);
    expect(benPlace?.points).toBe(5);
    expect(adaPlace?.normalized).toBe(benPlace?.normalized);
    expect(cyPlace?.startsWithLetter).toBe(false);
    expect(cyPlace?.points).toBe(0);

    const adaAnimal = animalRows.find((r) => r.participantId === "ada");
    const benAnimal = animalRows.find((r) => r.participantId === "ben");
    expect(adaAnimal?.startsWithLetter).toBe(false);
    expect(adaAnimal?.points).toBe(0);
    expect(benAnimal?.startsWithLetter).toBe(true);
    expect(benAnimal?.points).toBe(10);

    const scored = advance(ctx, review);
    expect(scored.phase).toBe("round_scores");
    const view = viewOf(scored, viewerOf(ADA));
    const rows = new Map(view.roundScores.map((row) => [row.participantId, row]));
    expect(rows.get("ada")?.roundPoints).toBe(10);
    expect(rows.get("ben")?.roundPoints).toBe(25);
    expect(rows.get("cy")?.roundPoints).toBe(5);
    expect(rows.get("ben")?.uniqueCount).toBe(2);
    expect(rows.get("ben")?.duplicateCount).toBe(1);
    expect(rows.get("ben")?.missedCount).toBe(1);
    expect(rows.get("ada")?.missedCount).toBe(2);
    expect(rows.get("ben")?.rank).toBe(1);
    expect(view.standings.find((s) => s.participantId === "ben")?.score).toBe(25);

    const leaderboard = getLeaderboard(scored);
    expect(leaderboard.entries.map((e) => e.id)).toEqual(["ben", "ada", "cy"]);
    expect(leaderboard.entries[0]?.score).toBe(25);
    expect(leaderboard.entries[0]?.badge).toBe("Leading");
    expect(leaderboard.entries[0]?.delta).toBe(25);
  });

  it("normalizes punctuation, case, accents and leading symbols when checking the letter", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toUpperCase();
    const lower = letter.toLowerCase();
    const nameCat = categoryId(writing, 0);

    const prefix = lower === "o" ? "Ọ" : `  -${letter}`;
    const answerA = `${prefix}la`;
    const answerB = `${lower}la!`;

    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: answerA });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: answerB });
    const review = advance(ctx, state);
    const rows = viewOf(review, viewerOf(ADA)).reviewBoard?.categories[0]?.answers ?? [];
    for (const row of rows) {
      expect(row.startsWithLetter).toBe(true);
      expect(row.points).toBe(5);
    }
  });

  it("refreshes stored podium fields when the champion leaves on final_podium (R6-11)", () => {
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      roundCount: 3,
      packId: CLASSIC_PACK,
    });
    let current = advance(ctx, state); // letter_spin round 1
    for (let round = 0; round < 3; round += 1) {
      expect(current.phase).toBe("letter_spin");
      current = advance(ctx, current); // writing
      if (round === 0) {
        const letter = (current.currentLetter ?? "a").toLowerCase();
        current = writeAnswers(ctx, current, ADA, { [categoryId(current, 0)]: `${letter}da` });
      }
      current = advance(ctx, current); // review
      current = advance(ctx, current); // round_scores
      if (round < 2) current = advance(ctx, current); // next letter_spin
    }
    current = advance(ctx, current); // final_podium
    expect(current.phase).toBe("final_podium");
    expect(viewOf(current, viewerOf(ADA)).podium?.winnerLabel).toBe("Ada");

    const left = handleParticipantChange(ctx, current, { type: "left", participantId: "ada" });
    expect((left.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    const podium = viewOf(left.state, viewerOf(BEN)).podium;
    expect(podium?.winnerLabel).toBe("No points scored");
    expect(podium?.summary).not.toContain("Ada");
    expect(podium?.entries.map((e) => e.participantId)).toEqual(["ben"]);
  });

  it("scores zero when nobody answered and shows no-points podium copy", () => {
    const { ctx, state } = start([ADA, BEN], { roundCount: 3, packId: CLASSIC_PACK });
    let current = advance(ctx, state); // letter_spin round 1
    for (let round = 0; round < 3; round += 1) {
      expect(current.phase).toBe("letter_spin");
      current = advance(ctx, current); // writing
      current = advance(ctx, current); // review
      current = advance(ctx, current); // round_scores
      if (round < 2) current = advance(ctx, current); // next letter_spin
    }
    const final = act(ctx, current, actorOf(MOD_GM), { type: "advance_phase" });
    expect(final.error).toBeUndefined();
    expect(final.state.phase).toBe("final_podium");
    const podium = viewOf(final.state, viewerOf(ADA)).podium;
    expect(podium?.winnerLabel).toBe("No points scored");
    expect(podium?.summary).toBe("Nobody landed a point this game!");
    expect(podium?.entries.every((e) => e.score === 0 && e.rank === 1)).toBe(true);
    const commit = final.effects?.find((e) => e.type === "commit_result");
    expect(commit && commit.type === "commit_result" ? commit.result.summary : "").toBe(
      "Nobody landed a point this game!",
    );
  });

  it("accumulates scores across multiple rounds and tracks rank movement", () => {
    const { ctx, state: initial } = start([ADA, BEN, CY], {
      packId: CLASSIC_PACK,
      roundCount: 3,
    });
    let current = initial;

    current = advance(ctx, current);
    current = advance(ctx, current);
    const letter1 = (current.currentLetter ?? "A").toLowerCase();
    const c1 = categoryId(current, 0);
    current = writeAnswers(ctx, current, ADA, { [c1]: `${letter1}da` });
    current = advance(ctx, current);
    current = advance(ctx, current);
    expect(
      viewOf(current, viewerOf(ADA)).roundScores.find((r) => r.participantId === "ada")?.totalScore,
    ).toBe(10);

    current = advance(ctx, current);
    current = advance(ctx, current);
    const letter2 = (current.currentLetter ?? "A").toLowerCase();
    const c2a = categoryId(current, 0);
    const c2b = categoryId(current, 1);
    current = writeAnswers(ctx, current, BEN, {
      [c2a]: `${letter2}ben`,
      [c2b]: `${letter2}place`,
    });
    current = advance(ctx, current);
    current = advance(ctx, current);
    const view2 = viewOf(current, viewerOf(ADA));
    const benRow = view2.roundScores.find((r) => r.participantId === "ben");
    expect(benRow?.roundPoints).toBe(20);
    expect(benRow?.totalScore).toBe(20);
    expect(benRow?.rank).toBe(1);
    expect(benRow?.previousRank).toBe(2);
    expect(view2.standings.find((s) => s.participantId === "ben")?.rank).toBe(1);
    expect(view2.standings.find((s) => s.participantId === "ada")?.rank).toBe(2);
    expect(view2.standings.find((s) => s.participantId === "cy")?.rank).toBe(3);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Group veto (Cap!) and GM strikes                                        */
/* -------------------------------------------------------------------------- */

describe("Group veto & GM strike controls", () => {
  function reviewScenario(
    participants: readonly GameParticipant[] = [ADA, BEN, CY, MOD_GM],
    configPartial: Partial<NpatConfig> = {},
  ) {
    const started = startWriting(participants, { packId: CLASSIC_PACK, ...configPartial });
    const { ctx } = started;
    const letter = (started.state.currentLetter ?? "a").toLowerCase();
    const other = letter === "z" ? "y" : "z";
    const nameCat = categoryId(started.state, 0);
    const placeCat = categoryId(started.state, 1);

    let state = writeAnswers(ctx, started.state, ADA, {
      [nameCat]: `${letter}da`,
      [placeCat]: `${letter}ba`,
    });
    state = writeAnswers(ctx, state, BEN, {
      [nameCat]: `${letter}mara`,
      [placeCat]: `${letter}ba`,
    });
    state = writeAnswers(ctx, state, CY, {
      [nameCat]: `${other}ola`,
      [placeCat]: `${letter}kure`,
    });
    const review = advance(ctx, state);
    return { ctx, review, nameCat, placeCat, letter, other };
  }

  it("recalculates duplicate vs unique immediately when a challenge strikes one answer", () => {
    const { ctx, review, nameCat } = reviewScenario();
    let board = viewOf(review, viewerOf(ADA)).reviewBoard;
    const before = board?.categories[0]?.answers ?? [];
    expect(before.find((r) => r.participantId === "ada")?.points).toBe(10);
    expect(before.find((r) => r.participantId === "ben")?.points).toBe(10);

    const placeBefore = board?.categories[1]?.answers ?? [];
    expect(placeBefore.find((r) => r.participantId === "ada")?.points).toBe(5);
    expect(placeBefore.find((r) => r.participantId === "ben")?.points).toBe(5);
    expect(placeBefore.find((r) => r.participantId === "cy")?.points).toBe(10);
    expect(placeBefore.find((r) => r.participantId === "ada")?.duplicateCount).toBe(2);

    const flagged = act(ctx, review, actorOf(ADA), {
      type: "flag_answer",
      targetParticipantId: "ben",
      categoryId: nameCat,
    });
    expect(flagged.error).toBeUndefined();
    board = viewOf(flagged.state, viewerOf(ADA)).reviewBoard;
    const benFlagged = board?.categories[0]?.answers.find((r) => r.participantId === "ben");
    expect(benFlagged?.flagged).toBe(true);
    expect(benFlagged?.flaggedBy).toEqual(["ada"]);
    expect(benFlagged?.flaggedByNames).toEqual(["Ada"]);
    // Challenger's own Cap! registers as the first strike vote.
    expect(benFlagged?.strikes).toBe(1);
    expect(benFlagged?.struck).toBe(false);
    expect(benFlagged?.points).toBe(10);
    expect(viewOf(flagged.state, viewerOf(ADA)).vetoCases).toHaveLength(1);

    // 3 competing players -> 2 eligible non-target voters -> need 2 strikes.
    // One Cap! vs one Keep is a tie, which keeps the answer.
    const tied = act(ctx, flagged.state, actorOf(CY), {
      type: "vote_veto",
      targetParticipantId: "ben",
      categoryId: nameCat,
      vote: "keep",
    });
    expect(tied.error).toBeUndefined();
    const tiedRow = viewOf(tied.state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(tiedRow?.struck).toBe(false);
    expect(tiedRow?.strikes).toBe(1);
    expect(tiedRow?.keeps).toBe(1);
    expect(tiedRow?.points).toBe(10);

    expect(
      act(ctx, tied.state, actorOf(BEN), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "keep",
      }).error,
    ).toBeDefined();
    expect(
      act(ctx, tied.state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "keep",
      }).error,
    ).toBeDefined();
    expect(
      act(ctx, tied.state, actorOf(ADA), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "strike",
      }).error,
    ).toBeDefined();

    // A second strike from another eligible voter reaches strict majority.
    const { ctx: ctx2, review: review2, nameCat: nameCat2 } = reviewScenario();
    const flag2 = noError(
      act(ctx2, review2, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat2,
      }),
    );
    const aloneRow = viewOf(flag2, STAGE_VIEWER).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(aloneRow?.struck).toBe(false);
    expect(aloneRow?.points).toBe(10);
    const struck = act(ctx2, flag2, actorOf(CY), {
      type: "vote_veto",
      targetParticipantId: "ben",
      categoryId: nameCat2,
      vote: "strike",
    });
    expect(struck.error).toBeUndefined();
    const struckView = viewOf(struck.state, STAGE_VIEWER);
    const struckRow = struckView.reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(struckRow?.struck).toBe(true);
    expect(struckRow?.vetoStruck).toBe(true);
    expect(struckRow?.points).toBe(0);
    expect(struckRow?.strikes).toBe(2);
    expect(struckRow?.keeps).toBe(0);
  });

  it("re-evaluates challenge voter eligibility dynamically so later disconnects cannot overturn votes", () => {
    const { ctx, review, nameCat } = reviewScenario([ADA, BEN, CY, DEE]);
    const flagged = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }),
    );
    const tiedKept = noError(
      act(ctx, flagged, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "keep",
      }),
    );
    // Two bystanders drop after the votes were cast: 1 Cap vs 1 Keep must stay kept.
    let afterDisconnect = noError(
      handleParticipantChange(ctx, tiedKept, { type: "disconnected", participantId: "ada" }),
    );
    afterDisconnect = noError(
      handleParticipantChange(ctx, afterDisconnect, { type: "disconnected", participantId: "dee" }),
    );
    const row = viewOf(afterDisconnect, viewerOf(BEN)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.strikes).toBe(1);
    expect(row?.keeps).toBe(1);
    expect(row?.vetoStruck).toBe(false);
    expect(row?.struck).toBe(false);
    expect(row?.points).toBe(10);
  });

  it("counts a late joiner's Cap! strike using the live connected voter threshold", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}mara` });
    const review = advance(ctx, state);

    // With only 2 players, the lone challenger cannot strike (eligible voters = 1).
    const flagged = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }),
    );
    let row = viewOf(flagged, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.strikes).toBe(1);
    expect(row?.vetoStruck).toBe(false);

    // A late joiner arrives and votes Cap! — the live threshold is now 2, so 2 strikes win.
    const lateJoiner = participant("eve", {
      nickname: "Eve",
      avatarColor: "plum",
      avatarIcon: "op_blitz",
    });
    const joined = handleParticipantChange(ctx, flagged, {
      type: "joined",
      participant: lateJoiner,
    }).state;
    const voted = noError(
      act(ctx, joined, actorOf(lateJoiner), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "strike",
      }),
    );
    row = viewOf(voted, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.strikes).toBe(2);
    expect(row?.vetoStruck).toBe(true);
    expect(row?.struck).toBe(true);
    expect(row?.points).toBe(0);
  });

  it("does not auto-strike a 2-player challenge from a lone challenger", () => {
    const started = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const letter = (started.state.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(started.state, 0);
    let state = writeAnswers(started.ctx, started.state, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(started.ctx, state, BEN, { [nameCat]: `${letter}mara` });
    const review = advance(started.ctx, state);

    const flagged = noError(
      act(started.ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }),
    );
    const row = viewOf(flagged, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.strikes).toBe(1);
    expect(row?.vetoStruck).toBe(false);
    expect(row?.struck).toBe(false);
    expect(row?.points).toBe(NPAT_UNIQUE_POINTS);
  });

  it("turns a duplicate pair into a unique 10 when the other duplicate gets struck", () => {
    const { ctx, review, placeCat } = reviewScenario();
    let state = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }),
    );
    state = noError(
      act(ctx, state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: placeCat,
        vote: "strike",
      }),
    );
    const rows = viewOf(state, viewerOf(ADA)).reviewBoard?.categories[1]?.answers ?? [];
    const adaRow = rows.find((r) => r.participantId === "ada");
    const benRow = rows.find((r) => r.participantId === "ben");
    const cyRow = rows.find((r) => r.participantId === "cy");
    expect(benRow?.struck).toBe(true);
    expect(benRow?.points).toBe(0);
    expect(adaRow?.struck).toBe(false);
    expect(adaRow?.unique).toBe(true);
    expect(adaRow?.duplicateCount).toBe(1);
    expect(adaRow?.points).toBe(10);
    expect(cyRow?.points).toBe(10);

    const scored = advance(ctx, state);
    const round = new Map(
      viewOf(scored, viewerOf(ADA)).roundScores.map((row) => [row.participantId, row]),
    );
    expect(round.get("ada")?.roundPoints).toBe(20);
    expect(round.get("ben")?.roundPoints).toBe(10);
    expect(round.get("cy")?.roundPoints).toBe(10);
    expect(round.get("ben")?.struckCount).toBe(1);
  });

  it("validates flag_answer and vote_veto rules", () => {
    const { ctx, review, nameCat, placeCat } = reviewScenario();
    expect(
      act(ctx, start([ADA, BEN]).state, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }).error,
    ).toBeDefined();

    expect(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ada",
        categoryId: nameCat,
      }).error,
    ).toBeDefined();

    expect(
      act(ctx, review, actorOf(MOD_GM), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }).error,
    ).toBeDefined();

    expect(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: "nope",
      }).error,
    ).toBeDefined();
    expect(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "nobody",
        categoryId: nameCat,
      }).error,
    ).toBeDefined();

    expect(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "cy",
        categoryId: nameCat,
      }).error,
    ).toBeDefined();

    const flagged = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }),
    );
    expect(
      act(ctx, flagged, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }).error,
    ).toBeDefined();

    const flaggedByCy = noError(
      act(ctx, flagged, actorOf(CY), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }),
    );
    const row = viewOf(flaggedByCy, viewerOf(ADA)).reviewBoard?.categories[1]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.flaggedBy).toEqual(["ada", "cy"]);

    expect(
      act(ctx, review, actorOf(ADA), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "strike",
      }).error,
    ).toBeDefined();
    expect(
      act(ctx, flagged, actorOf(MOD_GM), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: placeCat,
        vote: "strike",
      }).error,
    ).toBeDefined();
  });

  it("rejects player veto actions when allowGroupVeto is false, but GM strikes still work", () => {
    const { ctx, review, placeCat } = reviewScenario([ADA, BEN, CY, MOD_GM], {
      allowGroupVeto: false,
    });
    expect(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }).error,
    ).toBeDefined();
    expect(viewOf(review, viewerOf(ADA)).canFlag).toBe(false);

    const struck = act(ctx, review, actorOf(MOD_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: placeCat,
    });
    expect(struck.error).toBeUndefined();
    const row = viewOf(struck.state, viewerOf(ADA)).reviewBoard?.categories[1]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(true);
    expect(row?.gmStruck).toBe(true);
    expect(row?.points).toBe(0);
  });

  it("allows a playing GM to adjudicate strikes only when group veto is disabled", () => {
    const { ctx, review, placeCat } = reviewScenario([ADA, BEN, CY, PLAY_GM], {
      allowGroupVeto: false,
    });
    expect(viewOf(review, viewerOf(PLAY_GM)).canToggleStrike).toBe(true);
    const struck = act(ctx, review, actorOf(PLAY_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: placeCat,
    });
    expect(struck.error).toBeUndefined();
    const row = viewOf(struck.state, viewerOf(ADA)).reviewBoard?.categories[1]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(true);
    expect(row?.gmStruck).toBe(true);
  });

  it("lets moderating GMs strike and restore answers, overriding group votes when needed", () => {
    const { ctx, review, nameCat, placeCat } = reviewScenario([ADA, BEN, CY, PLAY_GM, MOD_GM]);

    expect(
      act(ctx, review, actorOf(ADA), {
        type: "gm_toggle_strike",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }).error,
    ).toBeDefined();

    // A competing (playing) GM cannot unilaterally override group veto while it is active.
    const struckByPlay = act(ctx, review, actorOf(PLAY_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: nameCat,
    });
    expect(struckByPlay.error).toBeDefined();
    expect(viewOf(review, viewerOf(PLAY_GM)).canToggleStrike).toBe(false);

    const struckByMod = act(ctx, review, actorOf(MOD_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: nameCat,
    });
    expect(struckByMod.error).toBeUndefined();
    let row = viewOf(struckByMod.state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(true);
    expect(row?.gmStruck).toBe(true);
    expect(row?.gmOverride).toBe("strike");
    expect(row?.points).toBe(0);

    const restored = act(ctx, struckByMod.state, actorOf(MOD_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: nameCat,
    });
    row = viewOf(restored.state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(false);
    expect(row?.gmOverride).toBe("keep");
    expect(row?.points).toBe(10);

    let state = noError(
      act(ctx, restored.state, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }),
    );
    state = noError(
      act(ctx, state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: placeCat,
        vote: "strike",
      }),
    );
    row = viewOf(state, viewerOf(ADA)).reviewBoard?.categories[1]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(true);
    expect(row?.vetoStruck).toBe(true);

    const gmRestore = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: placeCat,
    });
    expect(gmRestore.error).toBeUndefined();
    row = viewOf(gmRestore.state, viewerOf(ADA)).reviewBoard?.categories[1]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(false);
    expect(row?.vetoStruck).toBe(true);
    expect(row?.gmOverride).toBe("keep");
    expect(row?.points).toBe(5);

    const scored = advance(ctx, gmRestore.state);
    expect(
      act(ctx, scored, actorOf(MOD_GM), {
        type: "gm_toggle_strike",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }).error,
    ).toBeDefined();
  });

  it("flags and votes are public during review and surviving board values match round scores", () => {
    const { ctx, review, placeCat } = reviewScenario([ADA, BEN, CY, MOD_GM]);
    let state = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: placeCat,
      }),
    );
    state = noError(
      act(ctx, state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: placeCat,
        vote: "strike",
      }),
    );

    const stageReview = viewOf(state, STAGE_VIEWER);
    expect(
      stageReview.reviewBoard?.categories[1]?.answers.find((r) => r.participantId === "ben")
        ?.struck,
    ).toBe(true);
    expect(stageReview.vetoCases).toHaveLength(1);
    expect(stageReview.vetoCases[0]?.votes[0]?.vote).toBe("strike");

    const scored = advance(ctx, state);
    const scoredView = viewOf(scored, viewerOf(ADA));
    expect(scoredView.vetoCases).toHaveLength(1);
    expect(scoredView.roundScores.find((r) => r.participantId === "ada")?.roundPoints).toBe(20);
    expect(scoredView.roundScores.find((r) => r.participantId === "ben")?.roundPoints).toBe(10);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Participant changes & mid-game joins                                    */
/* -------------------------------------------------------------------------- */

describe("handleParticipantChange", () => {
  it("keeps writing open when the last unlocked connected player disconnects, so they can reconnect", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const nameCat = categoryId(writing, 0);
    const lockedByAda = lockIn(ctx, writing, ADA, { [nameCat]: "Ada" });
    expect(lockedByAda.phase).toBe("writing");

    const afterDisconnect = handleParticipantChange(ctx, lockedByAda, {
      type: "disconnected",
      participantId: "ben",
    });
    expect(afterDisconnect.state.phase).toBe("writing");
    expect(afterDisconnect.effects ?? []).not.toContainEqual(
      expect.objectContaining({ timerId: NPAT_REVIEW_TIMER_ID }),
    );

    // The writing timer is still live if nobody makes it back in time.
    const timedOut = handleTimer(afterDisconnect.state, NPAT_WRITING_TIMER_ID);
    expect(timedOut.state.phase).toBe("review");

    // Ben reconnects and can finish typing + lock in to open review.
    const reconnected = handleParticipantChange(ctx, afterDisconnect.state, {
      type: "reconnected",
      participantId: "ben",
    });
    expect(reconnected.state.phase).toBe("writing");
    const answered = writeAnswers(ctx, reconnected.state, BEN, { [nameCat]: "Ben" });
    const locked = lockIn(ctx, answered, BEN);
    expect(locked.phase).toBe("review");
  });

  it("auto-advances writing when a locked player leaves", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY], { packId: CLASSIC_PACK });
    const nameCat = categoryId(writing, 0);
    let state = lockIn(ctx, writing, ADA, { [nameCat]: "Ada" });
    state = lockIn(ctx, state, BEN, { [nameCat]: "Ben" });
    expect(state.phase).toBe("writing");

    const left = handleParticipantChange(ctx, state, { type: "left", participantId: "cy" });
    expect(left.state.phase).toBe("review");
    expect(left.state.roster.map((p) => p.id)).toEqual(["ada", "ben"]);
  });

  it("handles mid-game joins during writing and review", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const newPlayer = participant("eve", {
      nickname: "Eve",
      avatarColor: "plum",
      avatarIcon: "op_blitz",
    });
    const joined = handleParticipantChange(ctx, writing, { type: "joined", participant: newPlayer });
    expect(joined.state.roster.some((p) => p.id === "eve" && p.competing)).toBe(true);
    const eveView = viewOf(joined.state, viewerOf(newPlayer));
    expect(eveView.isCompeting).toBe(true);
    expect(eveView.canWrite).toBe(true);
    expect(eveView.standings.some((s) => s.participantId === "eve" && s.score === 0)).toBe(true);
    const nameCat = categoryId(joined.state, 0);
    const adaLocked = lockIn(ctx, joined.state, ADA, { [nameCat]: "Ada" });
    const benLocked = lockIn(ctx, adaLocked, BEN, { [nameCat]: "Ben" });
    expect(benLocked.phase).toBe("writing");

    const lateMod = participant("late-mod", { isGm: true, gmMode: "moderating" });
    const joinedMod = handleParticipantChange(ctx, benLocked, {
      type: "joined",
      participant: lateMod,
    });
    expect(viewOf(joinedMod.state, viewerOf(lateMod)).isCompeting).toBe(false);
    expect(joinedMod.state.phase).toBe("writing");
    const eveLocked = lockIn(ctx, joinedMod.state, newPlayer, { [nameCat]: "Eve" });
    expect(eveLocked.phase).toBe("review");
    expect(
      viewOf(eveLocked, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.some(
        (r) => r.participantId === "eve",
      ),
    ).toBe(true);
  });

  it("handles gm_changed between competing, playing GM and moderating GM", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: "Ada" });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: "Ben" });
    state = lockIn(ctx, state, BEN);
    expect(state.phase).toBe("writing");

    const gmChanged = handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: true,
      gmMode: "moderating",
    });
    expect(gmChanged.state.phase).toBe("review");
    const adaEntry = gmChanged.state.roster.find((p) => p.id === "ada");
    expect(adaEntry?.competing).toBe(false);
    expect(gmChanged.state.answersByParticipant.ada).toBeUndefined();
    expect(
      viewOf(gmChanged.state, viewerOf(BEN)).reviewBoard?.categories[0]?.answers.map(
        (a) => a.participantId,
      ),
    ).toEqual(["ben"]);

    const allMod = handleParticipantChange(ctx, gmChanged.state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    // Snapshot competitors stay on the review board so their locked-in
    // answers and scores survive an all-moderating review (R2-03).
    expect(
      viewOf(allMod.state, STAGE_VIEWER).reviewBoard?.categories[0]?.answers.map(
        (a) => a.participantId,
      ),
    ).toEqual(["ben"]);

    const back = handleParticipantChange(ctx, allMod.state, {
      type: "gm_changed",
      participantId: "ada",
      isGm: false,
      gmMode: "playing",
    });
    expect(back.state.roster.find((p) => p.id === "ada")?.competing).toBe(true);
    const row = viewOf(back.state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (a) => a.participantId === "ada",
    );
    expect(row?.points).toBe(0);
    expect(viewOf(back.state, viewerOf(ADA)).canFlag).toBe(true);
  });

  it("marks a playing GM who switches to moderating as non-competing while keeping earned points on the board", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY, PLAY_GM, MOD_GM], {
      packId: CLASSIC_PACK,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);

    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}ada` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}ben` });
    state = writeAnswers(ctx, state, CY, { [nameCat]: `${letter}cy` });
    state = lockIn(ctx, state, PLAY_GM, { [nameCat]: `${letter}play` });
    state = lockIn(ctx, state, ADA);
    state = lockIn(ctx, state, BEN);
    state = lockIn(ctx, state, CY);
    expect(state.phase).toBe("review");

    const scored = advance(ctx, state);
    expect(scored.phase).toBe("round_scores");
    const beforeRows = new Map(
      viewOf(scored, viewerOf(ADA)).standings.map((s) => [s.participantId, s] as const),
    );
    expect(beforeRows.get("gm-play")?.score).toBeGreaterThan(0);
    expect(beforeRows.get("gm-play")?.isCompeting).toBe(true);
    // A never-competing moderating GM stays off the board entirely.
    expect(beforeRows.has("gm-mod")).toBe(false);

    const switched = handleParticipantChange(ctx, scored, {
      type: "gm_changed",
      participantId: "gm-play",
      isGm: true,
      gmMode: "moderating",
    });

    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(CY), STAGE_VIEWER]) {
      const standings = viewOf(switched.state, viewer).standings;
      const gmRow = standings.find((s) => s.participantId === "gm-play");
      expect(gmRow).toBeDefined();
      expect(gmRow?.isCompeting).toBe(false);
      expect(gmRow?.score).toBeGreaterThan(0);
      for (const id of ["ada", "ben", "cy"]) {
        expect(standings.find((s) => s.participantId === id)?.isCompeting).toBe(true);
      }
      expect(standings.some((s) => s.participantId === "gm-mod")).toBe(false);
    }
  });

  it("removes a departed player's answers, votes, flags and scores cleanly", () => {
    const { ctx } = start([ADA, BEN, CY], { packId: CLASSIC_PACK });
    const writingStart = startWriting([ADA, BEN, CY], { packId: CLASSIC_PACK });
    const l = (writingStart.state.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writingStart.state, 0);
    let state = writeAnswers(ctx, writingStart.state, ADA, { [nameCat]: `${l}da` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${l}ba` });
    state = writeAnswers(ctx, state, CY, { [nameCat]: `${l}cy` });
    let reviewState = advance(ctx, state);
    reviewState = noError(
      act(ctx, reviewState, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "cy",
        categoryId: nameCat,
      }),
    );
    reviewState = noError(
      act(ctx, reviewState, actorOf(BEN), {
        type: "vote_veto",
        targetParticipantId: "cy",
        categoryId: nameCat,
        vote: "strike",
      }),
    );
    reviewState = noError(
      act(ctx, reviewState, actorOf(CY), {
        type: "flag_answer",
        targetParticipantId: "ada",
        categoryId: nameCat,
      }),
    );
    expect(viewOf(reviewState, STAGE_VIEWER).vetoCases.length).toBeGreaterThanOrEqual(2);

    const left = handleParticipantChange(ctx, reviewState, { type: "left", participantId: "cy" });
    expect(left.state.roster.some((p) => p.id === "cy")).toBe(false);
    expect(left.state.answersByParticipant.cy).toBeUndefined();
    const board = viewOf(left.state, STAGE_VIEWER).reviewBoard;
    expect(board?.categories[0]?.answers.map((a) => a.participantId)).toEqual(["ada", "ben"]);
    const adaRow = board?.categories[0]?.answers.find((a) => a.participantId === "ada");
    expect(adaRow?.flagged).toBe(false);
    expect(viewOf(left.state, STAGE_VIEWER).vetoCases).toHaveLength(0);
    expect(getLeaderboard(left.state).entries.map((e) => e.id)).toEqual(["ada", "ben"]);
  });

  it("keeps profile updates and reconnects working in every phase", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const renamed = participant("ada", {
      nickname: "Adaeze",
      avatarColor: "plum",
      avatarIcon: "op_rico",
    });
    let state = noError(
      handleParticipantChange(ctx, writing, { type: "profile_updated", participant: renamed }),
    );
    expect(
      viewOf(state, viewerOf(BEN)).standings.find((s) => s.participantId === "ada")?.nickname,
    ).toBe("Adaeze");
    expect(getLeaderboard(state).entries.find((e) => e.id === "ada")?.label).toBe("Adaeze");

    const disconnected = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "ben",
    });
    expect(viewOf(disconnected.state, viewerOf(BEN)).canWrite).toBe(false);
    state = handleParticipantChange(ctx, disconnected.state, {
      type: "reconnected",
      participantId: "ben",
    }).state;
    expect(viewOf(state, viewerOf(BEN)).canWrite).toBe(true);

    expect(
      handleParticipantChange(ctx, state, { type: "reconnected", participantId: "ghost" }).state,
    ).toBeDefined();
    expect(
      handleParticipantChange(ctx, state, {
        type: "gm_changed",
        participantId: "ghost",
        isGm: true,
        gmMode: "moderating",
      }).state,
    ).toBeDefined();
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Secret projection invariants across every phase                         */
/* -------------------------------------------------------------------------- */

describe("Strict secret projection invariants", () => {
  it("never leaks drafts during letter_spin, writing or final podium to non-moderators", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, MOD_GM, PLAY_GM], {
      packId: CLASSIC_PACK,
      roundCount: 3,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    const placeCat = categoryId(writing, 1);
    const secretA = `${letter.toUpperCase()}inobiaSecret`;
    const secretB = `${letter.toUpperCase()}anzibarSecret`;
    let state = writeAnswers(ctx, writing, BEN, {
      [nameCat]: secretA,
      [placeCat]: secretB,
    });
    state = writeAnswers(ctx, state, ADA, {
      [nameCat]: `${letter.toUpperCase()}daDraft`,
      [placeCat]: `${letter.toUpperCase()}baDraft`,
    });

    const modView = viewOf(state, viewerOf(MOD_GM));
    expect(JSON.stringify(modView)).toContain(secretA);
    expect(JSON.stringify(modView)).toContain(secretB);

    const adaDraftName = `${letter.toUpperCase()}daDraft`;
    const adaDraftPlace = `${letter.toUpperCase()}baDraft`;
    const forbiddenByViewer: Record<string, string[]> = {
      ada: [secretA, secretB],
      ben: [adaDraftName, adaDraftPlace],
      "play-gm": [secretA, secretB, adaDraftName, adaDraftPlace],
      stage: [secretA, secretB, adaDraftName, adaDraftPlace],
    };
    const viewers = [
      ["ada", viewerOf(ADA)],
      ["ben", viewerOf(BEN)],
      ["play-gm", viewerOf(PLAY_GM)],
      ["stage", STAGE_VIEWER],
    ] as const;
    for (const [label, viewer] of viewers) {
      const view = viewOf(state, viewer);
      const json = JSON.stringify(view);
      for (const forbidden of forbiddenByViewer[label] ?? []) {
        expect(json, `${label} must not see ${forbidden}`).not.toContain(forbidden);
      }
      expect(view.moderatorAnswers, label).toBeNull();
      expect(view.reviewBoard, label).toBeNull();
    }
    // Each player sees their own draft in myAnswers
    expect(viewOf(state, viewerOf(ADA)).myAnswers?.[nameCat]).toBe(adaDraftName);
    expect(viewOf(state, viewerOf(BEN)).myAnswers?.[nameCat]).toBe(secretA);
    expect(viewOf(state, STAGE_VIEWER).myAnswers).toBeNull();

    const scored = advance(ctx, advance(ctx, state));
    const nextSpin = advance(ctx, scored);
    expect(nextSpin.phase).toBe("letter_spin");
    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(nextSpin, viewer);
      const json = JSON.stringify(view);
      expect(json).not.toContain(secretA);
      expect(json).not.toContain(secretB);
      expect(view.reviewBoard).toBeNull();
      expect(view.moderatorAnswers).toBeNull();
    }
    expect(viewOf(nextSpin, viewerOf(MOD_GM)).moderatorAnswers).not.toBeNull();

    const reviewState = advance(ctx, advance(ctx, nextSpin));
    expect(viewOf(reviewState, STAGE_VIEWER).reviewBoard).not.toBeNull();
  });

  it("publishes answers only once review opens, then clears them after the podium", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], {
      packId: CLASSIC_PACK,
      roundCount: 3,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    const answer = `${letter.toUpperCase()}maraGem`;
    const filled = writeAnswers(ctx, writing, ADA, { [nameCat]: answer });
    const review = advance(ctx, filled);
    const reviewStage = viewOf(review, STAGE_VIEWER);
    expect(
      reviewStage.reviewBoard?.categories[0]?.answers.find((r) => r.participantId === "ada")?.raw,
    ).toBe(answer);
    expect(
      viewOf(review, viewerOf(BEN)).reviewBoard?.categories[0]?.answers.find(
        (r) => r.participantId === "ada",
      )?.raw,
    ).toBe(answer);

    const scored = advance(ctx, review);
    expect(
      viewOf(scored, STAGE_VIEWER).reviewBoard?.categories[0]?.answers.find(
        (r) => r.participantId === "ada",
      )?.raw,
    ).toBe(answer);
    const ended = noError(act(ctx, scored, actorOf(MOD_GM), { type: "end_game" }));
    const finalStage = viewOf(ended, STAGE_VIEWER);
    expect(finalStage.reviewBoard).toBeNull();
    expect(finalStage.podium).not.toBeNull();
    expect(JSON.stringify(finalStage)).not.toContain(answer);
    expect(viewOf(ended, viewerOf(ADA)).myAnswers).toBeNull();
    expect(
      viewOf(ended, viewerOf(MOD_GM)).moderatorAnswers?.every(
        (row) => Object.keys(row.answers).length === 0,
      ),
    ).toBe(true);
  });

  it("projects serializable views with consistent booleans for each role", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, MOD_GM, PLAY_GM]);
    const views: Record<string, NpatView> = {
      ada: viewOf(writing, viewerOf(ADA)),
      mod: viewOf(writing, viewerOf(MOD_GM)),
      play: viewOf(writing, viewerOf(PLAY_GM)),
      stage: viewOf(writing, STAGE_VIEWER),
    };
    for (const view of Object.values(views)) {
      expect(() => JSON.stringify(view)).not.toThrow();
      expect(view.phase).toBe("writing");
      expect(view.answerMaxLength).toBe(NPAT_ANSWER_MAX_LENGTH);
    }
    expect(views.ada?.isCompeting).toBe(true);
    expect(views.ada?.isModerating).toBe(false);
    expect(views.ada?.canActAsGm).toBe(false);
    expect(views.ada?.canWrite).toBe(true);
    expect(views.ada?.canFlag).toBe(false);
    expect(views.play?.isCompeting).toBe(true);
    expect(views.play?.canActAsGm).toBe(true);
    expect(views.play?.canPauseTimer).toBe(true);
    expect(views.play?.canAdvancePhase).toBe(true);
    expect(views.mod?.isCompeting).toBe(false);
    expect(views.mod?.isModerating).toBe(true);
    expect(views.mod?.canActAsGm).toBe(true);
    expect(views.mod?.canWrite).toBe(false);
    expect(views.mod?.canFlag).toBe(false);
    expect(views.mod?.canToggleStrike).toBe(false);
    expect(views.stage?.isCompeting).toBe(false);
    expect(views.stage?.canActAsGm).toBe(false);
    expect(views.stage?.myAnswers).toBeNull();
    expect(views.stage?.moderatorAnswers).toBeNull();
    expect(views.stage?.canAdvancePhase).toBe(false);
    expect(views.ada?.canAdvancePhase).toBe(false);

    const review = advance(ctx, writing);
    const reviewAda = viewOf(review, viewerOf(ADA));
    const reviewMod = viewOf(review, viewerOf(MOD_GM));
    const reviewPlay = viewOf(review, viewerOf(PLAY_GM));
    const reviewStage = viewOf(review, STAGE_VIEWER);
    expect(reviewAda.canFlag).toBe(true);
    expect(reviewAda.canVoteVeto).toBe(true);
    expect(reviewAda.canToggleStrike).toBe(false);
    expect(reviewAda.canWrite).toBe(false);
    expect(reviewMod.canToggleStrike).toBe(true);
    expect(reviewPlay.canToggleStrike).toBe(false);
    expect(reviewPlay.canFlag).toBe(true);
    expect(reviewStage.canToggleStrike).toBe(false);
    expect(reviewStage.canFlag).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Leaderboard, podium & final result contract                             */
/* -------------------------------------------------------------------------- */

describe("Leaderboard, podium and GameFinalResult", () => {
  it("builds an individual leaderboard of competing players only", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, PLAY_GM, MOD_GM], {
      packId: CLASSIC_PACK,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(ctx, state, PLAY_GM, { [nameCat]: `${letter}play` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}da` });
    const scored = advance(ctx, advance(ctx, state));

    const leaderboard = getLeaderboard(scored);
    expect(leaderboard.mode).toBe("individual");
    expect(leaderboard.unit).toBe("pts");
    expect(leaderboard.title).toBe("NPAT Standings");
    expect(leaderboard.entries.map((e) => e.id)).toEqual(["gm-play", "ada", "ben"]);
    expect(leaderboard.entries.some((e) => e.id === "gm-mod")).toBe(false);
    const play = leaderboard.entries.find((e) => e.id === "gm-play");
    expect(play?.score).toBe(10);
    expect(play?.delta).toBe(10);
    expect(play?.rank).toBe(1);
    expect(play?.badge).toBe("Leading");
    const ada = leaderboard.entries.find((e) => e.id === "ada");
    const ben = leaderboard.entries.find((e) => e.id === "ben");
    expect(ada?.score).toBe(5);
    expect(ben?.score).toBe(5);
    expect(ada?.rank).toBe(2);
    expect(ben?.rank).toBe(2);
  });

  it("produces a correct final podium, highlights and committed result", () => {
    const { ctx, state: initial } = start([ADA, BEN, CY, MOD_GM], {
      packId: CLASSIC_PACK,
      roundCount: 3,
    });
    let state = initial;
    state = advance(ctx, state);
    state = advance(ctx, state);
    const l1 = (state.currentLetter ?? "a").toLowerCase();
    const c1 = categoryId(state, 0);
    const c2 = categoryId(state, 1);
    state = writeAnswers(ctx, state, ADA, { [c1]: `${l1}da`, [c2]: `${l1}ba` });
    state = writeAnswers(ctx, state, BEN, { [c1]: `${l1}ben`, [c2]: `${l1}benPlace` });
    state = advance(ctx, state);
    const flagResult = act(ctx, state, actorOf(ADA), {
      type: "flag_answer",
      targetParticipantId: "ben",
      categoryId: c1,
    });
    expect(flagResult.error).toBeUndefined();
    const strikeResult = act(ctx, flagResult.state, actorOf(CY), {
      type: "vote_veto",
      targetParticipantId: "ben",
      categoryId: c1,
      vote: "strike",
    });
    expect(strikeResult.error).toBeUndefined();
    state = advance(ctx, strikeResult.state);

    state = advance(ctx, state);
    state = advance(ctx, state);
    const l2 = (state.currentLetter ?? "a").toLowerCase();
    const c21 = categoryId(state, 0);
    state = writeAnswers(ctx, state, ADA, { [c21]: `${l2}adaTwo` });
    state = writeAnswers(ctx, state, BEN, { [c21]: `${l2}benTwo` });
    state = advance(ctx, state);
    state = advance(ctx, state);

    state = advance(ctx, state);
    state = advance(ctx, state);
    const l3 = (state.currentLetter ?? "a").toLowerCase();
    state = writeAnswers(ctx, state, CY, {
      [categoryId(state, 0)]: `${l3}cyOne`,
      [categoryId(state, 1)]: `${l3}cyTwo`,
      [categoryId(state, 2)]: `${l3}cyThree`,
    });
    state = advance(ctx, state);
    const scored = advance(ctx, state);
    expect(
      viewOf(scored, viewerOf(ADA)).standings.find((s) => s.participantId === "ada")?.score,
    ).toBe(30);
    expect(
      viewOf(scored, viewerOf(ADA)).standings.find((s) => s.participantId === "ben")?.score,
    ).toBe(20);
    expect(
      viewOf(scored, viewerOf(ADA)).standings.find((s) => s.participantId === "cy")?.score,
    ).toBe(30);

    const finalResult = act(ctx, scored, actorOf(MOD_GM), { type: "advance_phase" });
    expect(finalResult.error).toBeUndefined();
    const finalState = finalResult.state;
    expect(finalState.phase).toBe("final_podium");
    const view = viewOf(finalState, viewerOf(ADA));
    expect(view.podium?.winnerLabel).toContain("Ada");
    expect(view.podium?.winnerLabel).toContain("Cy");
    expect(view.podium?.winnerLabel).toContain("tie");
    expect(view.podium?.summary).toContain("tied at 30");
    const uniqueHighlight = view.podium?.highlights.find((h) => h.label === "Unique Gems");
    expect(uniqueHighlight?.value).toContain("Ada");
    const capHighlight = view.podium?.highlights.find((h) => h.label === "Cap! Caller");
    expect(capHighlight?.value).toContain("Ada");
    expect(
      view.podium?.entries
        .map((e) => e.participantId)
        .slice(0, 2)
        .sort(),
    ).toEqual(["ada", "cy"]);
    expect(view.podium?.entries.some((e) => e.participantId === "gm-mod")).toBe(false);

    const commit = finalResult.effects?.find((e) => e.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("npat");
      expect(commit.result.standings).toHaveLength(3);
      expect(commit.result.standings.find((s) => s.participantId === "ada")).toMatchObject({
        rawScore: 30,
        rank: 1,
      });
      expect(commit.result.standings.find((s) => s.participantId === "ben")).toMatchObject({
        rawScore: 20,
        rank: 3,
      });
      expect(commit.result.summary).toBe(view.podium?.summary);
      expect(commit.result.highlights).toEqual(view.podium?.highlights);
    }

    expect(act(ctx, finalState, actorOf(MOD_GM), { type: "end_game" }).error).toBeDefined();
  });

  it("handles end_game before any round is scored with no-points podium copy", () => {
    const { ctx, state } = start([ADA, BEN], { roundCount: 4 });
    const ended = noError(act(ctx, state, actorOf(MOD_GM), { type: "end_game" }));
    expect(ended.phase).toBe("final_podium");
    const view = viewOf(ended, viewerOf(ADA));
    expect(view.podium?.winnerLabel).toBe("No points scored");
    expect(view.podium?.summary).toBe("Nobody landed a point this game!");
    expect(view.podium?.highlights.find((h) => h.label === "Rounds Scored")?.value).toBe("0");
  });

  it("handles a single competitor at the podium", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    const answered = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    const alone = handleParticipantChange(ctx, answered, { type: "left", participantId: "ben" }).state;
    const review = advance(ctx, alone);
    const scored = advance(ctx, review);
    const ended = noError(act(ctx, scored, actorOf(MOD_GM), { type: "end_game" }));
    const view = viewOf(ended, viewerOf(ADA));
    expect(view.podium?.winnerLabel).toBe("Ada");
    expect(view.podium?.summary).toBe("Ada won with 10 points!");
    expect(view.standings).toHaveLength(1);
  });

  it("handles a podium with zero competing players gracefully", () => {
    const { ctx, state } = start([MOD_GM], { roundCount: 3 });
    expect(viewOf(state, STAGE_VIEWER).isCompeting).toBe(false);
    const ended = noError(act(ctx, state, actorOf(MOD_GM), { type: "end_game" }));
    const view = viewOf(ended, STAGE_VIEWER);
    expect(view.podium?.winnerLabel).toBe("No winner");
    expect(view.podium?.summary).toBe("No one competed in this game.");
    expect(view.standings).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Multi-round letters & edge cases                                       */
/* -------------------------------------------------------------------------- */

describe("Letter selection & edge cases", () => {
  it("never repeats a letter across a full 10-round game and only draws from NPAT_LETTERS", () => {
    const { ctx, state: initial } = start([ADA, BEN], {
      roundCount: 10,
      packId: CLASSIC_PACK,
    });
    let state = advance(ctx, initial); // letter_spin round 1
    const seen: string[] = [];
    for (let round = 0; round < 10; round += 1) {
      expect(state.phase).toBe("letter_spin");
      const letter = state.currentLetter ?? "";
      expect(NPAT_LETTERS.includes(letter)).toBe(true);
      expect(seen.includes(letter)).toBe(false);
      seen.push(letter);
      state = advance(ctx, state); // writing
      state = advance(ctx, state); // review
      state = advance(ctx, state); // round_scores
      if (round < 9) state = advance(ctx, state); // next letter_spin
    }
    expect(seen).toHaveLength(10);
    expect(new Set(seen).size).toBe(10);
    const final = advance(ctx, state);
    expect(final.phase).toBe("final_podium");
  });

  it("does not mutate previous state objects on actions", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const snapshot = JSON.stringify(writing);
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    const updated = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    expect(JSON.stringify(writing)).toBe(snapshot);
    expect(updated).not.toBe(writing);
    const review = advance(ctx, updated);
    expect(JSON.stringify(updated)).toContain(`${letter}da`);
    expect(review.phase).toBe("review");
  });

  it("ignores malformed extra fields via zod parsing before engine dispatch", () => {
    const parsed = NpatActionSchema.parse({
      type: "lock_in",
      answers: { a: "Ada" },
    });
    expect(parsed).toEqual({ type: "lock_in", answers: { a: "Ada" } });
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const state = lockIn(
      ctx,
      writing,
      ADA,
      parsed.type === "lock_in" ? parsed.answers : undefined,
    );
    expect(viewOf(state, viewerOf(ADA)).myLockedIn).toBe(true);
  });

  it("allows players to lock in with blank answers and scores their round as zero", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    let state = lockIn(ctx, writing, ADA);
    state = lockIn(ctx, state, BEN);
    expect(state.phase).toBe("review");
    const scored = advance(ctx, state);
    expect(viewOf(scored, viewerOf(ADA)).roundScores.every((r) => r.roundPoints === 0)).toBe(true);
    expect(viewOf(scored, viewerOf(ADA)).roundScores.every((r) => r.rank === 1)).toBe(true);
  });

  it("uses injected randomness and handles seeded determinism", () => {
    const first = start([ADA, BEN], { roundCount: 5 }, { random: seededRandom(123) });
    const second = start([ADA, BEN], { roundCount: 5 }, { random: seededRandom(123) });
    const firstSpin = advance(first.ctx, first.state);
    const secondSpin = advance(second.ctx, second.state);
    expect(firstSpin.currentLetter).toBe(secondSpin.currentLetter);
    expect(firstSpin.categories).toHaveLength(5);
    // Referenced to avoid unused fixture warning in editors.
    expect(DEE.isGm).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Round 2 live-verified regressions                                      */
/* -------------------------------------------------------------------------- */

describe("Round 2 NPAT regressions", () => {
  it("rejects bare single-letter answers (including with punctuation/emoji) as zero points", () => {
    expect(npatAnswerStartsWithLetter("Y", "Y")).toBe(false);
    expect(npatAnswerStartsWithLetter("Y!!", "Y")).toBe(false);
    expect(npatAnswerStartsWithLetter("Y🍕", "Y")).toBe(false);
    expect(npatAnswerStartsWithLetter("Yam", "Y")).toBe(true);

    const { ctx, state: writing } = startWriting([ADA, BEN], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: letter });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter.toUpperCase()}!` });
    const review = advance(ctx, state);
    const rows = viewOf(review, viewerOf(ADA)).reviewBoard?.categories[0]?.answers ?? [];
    for (const row of rows) {
      expect(row.startsWithLetter).toBe(false);
      expect(row.points).toBe(0);
    }
    const scored = advance(ctx, review);
    expect(
      viewOf(scored, viewerOf(ADA)).roundScores.every((r) => r.roundPoints === 0),
    ).toBe(true);
  });

  it("keeps a struck answer at 0 when a supporting voter disconnects during review", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, BEN, { [nameCat]: `${letter}mara` });
    const review = advance(ctx, state);

    state = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }),
    );
    state = noError(
      act(ctx, state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "strike",
      }),
    );
    let row = viewOf(state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.struck).toBe(true);
    expect(row?.points).toBe(0);

    // Cy (a supporting voter) drops offline mid-review.
    const dropped = noError(
      handleParticipantChange(ctx, state, { type: "disconnected", participantId: "cy" }),
    );
    row = viewOf(dropped, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (r) => r.participantId === "ben",
    );
    expect(row?.vetoStruck).toBe(true);
    expect(row?.struck).toBe(true);
    expect(row?.points).toBe(0);
  });

  it("preserves answers and an in-progress Cap! verdict when a player becomes moderating GM during review", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY], { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}mara` });
    state = writeAnswers(ctx, state, CY, { [nameCat]: `${letter}la` });
    const review = advance(ctx, state);

    state = noError(
      act(ctx, review, actorOf(ADA), {
        type: "flag_answer",
        targetParticipantId: "ben",
        categoryId: nameCat,
      }),
    );
    state = noError(
      act(ctx, state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ben",
        categoryId: nameCat,
        vote: "strike",
      }),
    );

    const changed = noError(
      handleParticipantChange(ctx, state, {
        type: "gm_changed",
        participantId: "ada",
        isGm: true,
        gmMode: "moderating",
      }),
    );
    expect(changed.roster.find((p) => p.id === "ada")?.competing).toBe(false);
    expect(changed.answersByParticipant.ada?.[nameCat]).toBe(`${letter}da`);
    const veto = changed.vetoes[`ben::${nameCat}`];
    expect(veto?.flaggedBy).toContain("ada");
    expect(veto?.votes.ada).toBe("strike");

    const rows = viewOf(changed, viewerOf(BEN)).reviewBoard?.categories[0]?.answers ?? [];
    const adaRow = rows.find((r) => r.participantId === "ada");
    const benRow = rows.find((r) => r.participantId === "ben");
    expect(adaRow?.points).toBe(10);
    expect(benRow?.struck).toBe(true);
    expect(benRow?.points).toBe(0);
  });

  it("blocks a competing playing GM from striking a rival duplicate to self-upgrade 5 -> 10 when group veto is off", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, PLAY_GM, MOD_GM], {
      packId: CLASSIC_PACK,
      allowGroupVeto: false,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const placeCat = categoryId(writing, 1);
    let state = writeAnswers(ctx, writing, ADA, { [placeCat]: `${letter}ba` });
    state = writeAnswers(ctx, state, BEN, { [placeCat]: `${letter}ba` });
    state = writeAnswers(ctx, state, PLAY_GM, { [placeCat]: `${letter}ba` });
    const review = advance(ctx, state);

    const before = viewOf(review, viewerOf(ADA)).reviewBoard?.categories[1]?.answers ?? [];
    expect(before.find((r) => r.participantId === "gm-play")?.points).toBe(5);
    expect(before.find((r) => r.participantId === "ben")?.points).toBe(5);

    const rivalStrike = act(ctx, review, actorOf(PLAY_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: placeCat,
    });
    expect(rivalStrike.error).toBeDefined();
    const afterBlocked = viewOf(review, viewerOf(ADA)).reviewBoard?.categories[1]?.answers ?? [];
    expect(afterBlocked.find((r) => r.participantId === "ben")?.struck).toBe(false);

    const modStrike = act(ctx, review, actorOf(MOD_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: "ben",
      categoryId: placeCat,
    });
    expect(modStrike.error).toBeUndefined();
    const afterMod = viewOf(modStrike.state, viewerOf(ADA)).reviewBoard?.categories[1]?.answers ?? [];
    expect(afterMod.find((r) => r.participantId === "ben")?.struck).toBe(true);
  });

  it("formats 3+ tied winners cleanly in the podium summary", () => {
    const { ctx, state: initial } = start([ADA, BEN, CY, MOD_GM], {
      roundCount: 3,
      packId: CLASSIC_PACK,
    });
    let state = advance(ctx, initial); // letter_spin
    state = advance(ctx, state); // writing
    const letter = (state.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(state, 0);
    state = writeAnswers(ctx, state, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}ola` });
    state = writeAnswers(ctx, state, CY, { [nameCat]: `${letter}chi` });
    state = advance(ctx, state); // review
    const finished = noError(act(ctx, state, actorOf(MOD_GM), { type: "end_game" }));
    const podium = viewOf(finished, viewerOf(ADA)).podium;
    expect(podium?.winnerLabel).toBe("Ada, Ben & Cy tie");
    expect(podium?.summary).toBe("Ada, Ben & Cy tied at 10!");
  });
});

/* -------------------------------------------------------------------------- */
/* QA regression fixes                                                        */
/* -------------------------------------------------------------------------- */

describe("NPAT QA regression fixes", () => {
  it("preserves multi-word drafts with trailing spaces until lock-in", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, MOD_GM], {
      packId: CLASSIC_PACK,
    });
    const nameCat = categoryId(writing, 0);
    const letter = (writing.currentLetter ?? "a").toLowerCase();

    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da Bola ` });
    expect(viewOf(state, viewerOf(ADA)).myAnswers?.[nameCat]).toBe(`${letter}da Bola `);

    // Control characters are stripped and length is clamped without trimming.
    state = writeAnswers(ctx, state, ADA, {
      [nameCat]: `  ${letter}da\u0000 Bola  `,
    });
    expect(viewOf(state, viewerOf(ADA)).myAnswers?.[nameCat]).toBe(`  ${letter}da Bola  `);

    const long = `${letter}${"x".repeat(NPAT_ANSWER_MAX_LENGTH + 12)}`;
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `  ${long}  ` });
    const benAnswer = viewOf(state, viewerOf(BEN)).myAnswers?.[nameCat] ?? "";
    expect(benAnswer).toHaveLength(NPAT_ANSWER_MAX_LENGTH);
    expect(benAnswer.startsWith("  ")).toBe(true);

    // Lock-in trims the stored answer.
    const locked = lockIn(ctx, state, ADA);
    expect(viewOf(locked, viewerOf(ADA)).myAnswers?.[nameCat]).toBe(`${letter}da Bola`);
  });

  it("excludes a demoted snapshot competitor from the Cap! strike threshold (2 of 3 passes)", () => {
    const evi = participant("evi", {
      nickname: "Evi",
      avatarColor: "plum",
      avatarIcon: "op_chill",
    });
    const players = [ADA, BEN, CY, DEE, evi];
    const { ctx, state: writing } = startWriting(players, { packId: CLASSIC_PACK });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);

    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}mara` });
    state = writeAnswers(ctx, state, CY, { [nameCat]: `${letter}la` });
    state = writeAnswers(ctx, state, DEE, { [nameCat]: `${letter}dee` });
    state = writeAnswers(ctx, state, evi, { [nameCat]: `${letter}vi` });
    const review = advance(ctx, state);

    // Evi flips to moderating GM during review: still scored, no longer competing.
    state = noError(
      handleParticipantChange(ctx, review, {
        type: "gm_changed",
        participantId: "evi",
        isGm: true,
        gmMode: "moderating",
      }),
    );
    const rows = viewOf(state, viewerOf(BEN)).reviewBoard?.categories[0]?.answers ?? [];
    const eviRow = rows.find((row) => row.participantId === "evi");
    expect(eviRow?.isCompeting).toBe(false);
    expect(eviRow?.points).toBe(10);

    // Snapshot competitors demoted to moderating mid-review can still be challenged.
    const eviFlagged = act(ctx, state, actorOf(BEN), {
      type: "flag_answer",
      targetParticipantId: "evi",
      categoryId: nameCat,
    });
    expect(eviFlagged.error).toBeUndefined();
    const eviAfterFlag = viewOf(eviFlagged.state, viewerOf(BEN)).reviewBoard?.categories[0]?.answers.find(
      (row) => row.participantId === "evi",
    );
    expect(eviAfterFlag?.flagged).toBe(true);
    expect(eviAfterFlag?.strikes).toBe(1);

    // Ben flags Ada (strike #1). With 3 eligible non-target competing voters
    // (Ben, Cy, Dee), one strike is not a strict majority.
    state = noError(
      act(ctx, state, actorOf(BEN), {
        type: "flag_answer",
        targetParticipantId: "ada",
        categoryId: nameCat,
      }),
    );
    let adaRow = viewOf(state, viewerOf(BEN)).reviewBoard?.categories[0]?.answers.find(
      (row) => row.participantId === "ada",
    );
    expect(adaRow?.strikes).toBe(1);
    expect(adaRow?.vetoStruck).toBe(false);

    // Cy's strike makes it 2 of 3 eligible voters -> struck (the old threshold
    // counted demoted Evi, requiring 3 of 4 and silently keeping the answer).
    state = noError(
      act(ctx, state, actorOf(CY), {
        type: "vote_veto",
        targetParticipantId: "ada",
        categoryId: nameCat,
        vote: "strike",
      }),
    );
    adaRow = viewOf(state, viewerOf(BEN)).reviewBoard?.categories[0]?.answers.find(
      (row) => row.participantId === "ada",
    );
    expect(adaRow?.strikes).toBe(2);
    expect(adaRow?.vetoStruck).toBe(true);
    expect(adaRow?.struck).toBe(true);
    expect(adaRow?.points).toBe(0);
  });

  it("prunes a kicked or departed player from roundScores", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY], {
      packId: CLASSIC_PACK,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let state = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    state = writeAnswers(ctx, state, BEN, { [nameCat]: `${letter}ola` });
    state = writeAnswers(ctx, state, CY, { [nameCat]: `${letter}chi` });
    const review = advance(ctx, state);
    const scored = advance(ctx, review);
    expect(scored.phase).toBe("round_scores");
    expect(viewOf(scored, viewerOf(ADA)).roundScores.map((r) => r.participantId)).toContain(
      "cy",
    );

    const left = handleParticipantChange(ctx, scored, { type: "left", participantId: "cy" });
    expect(left.state.phase).toBe("round_scores");
    expect(left.state.lastRoundScores.some((row) => row.participantId === "cy")).toBe(false);
    expect(
      viewOf(left.state, viewerOf(ADA)).roundScores.some((row) => row.participantId === "cy"),
    ).toBe(false);
  });

  it("keeps the review board and locked-in scores when every competitor switches to moderating (R2-03)", () => {
    const { ctx, state: writing } = startWriting([ADA, BEN, CY, MOD_GM], {
      packId: CLASSIC_PACK,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);

    let cur = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    cur = writeAnswers(ctx, cur, BEN, { [nameCat]: `${letter}mara` });
    cur = writeAnswers(ctx, cur, CY, { [nameCat]: `${letter}la` });
    cur = advance(ctx, cur);
    expect(cur.phase).toBe("review");

    for (const competitor of [ADA, BEN, CY]) {
      cur = noError(
        handleParticipantChange(ctx, cur, {
          type: "gm_changed",
          participantId: competitor.id,
          isGm: true,
          gmMode: "moderating",
        }),
      );
    }
    const allModerating = cur;

    const rows = viewOf(allModerating, viewerOf(MOD_GM)).reviewBoard?.categories[0]?.answers ?? [];
    expect(rows.map((row) => row.participantId).sort()).toEqual(["ada", "ben", "cy"]);
    for (const row of rows) {
      expect(row.points).toBe(NPAT_UNIQUE_POINTS);
    }

    const scored = advance(ctx, allModerating);
    expect(scored.phase).toBe("round_scores");
    expect(scored.participantScores["ada"]).toBe(NPAT_UNIQUE_POINTS);
    expect(scored.participantScores["ben"]).toBe(NPAT_UNIQUE_POINTS);
    expect(scored.participantScores["cy"]).toBe(NPAT_UNIQUE_POINTS);
    const board = getLeaderboard(scored)?.entries ?? [];
    for (const id of ["ada", "ben", "cy"]) {
      expect(board.find((entry) => entry.id === id)?.score).toBe(NPAT_UNIQUE_POINTS);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Round 3 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 3 mid-review moderating GM answer lock-in fixes", () => {
  function setupDemotedPlayingGm() {
    const { ctx, state: writing } = startWriting([ADA, BEN, PLAY_GM, MOD_GM], {
      packId: CLASSIC_PACK,
    });
    const letter = (writing.currentLetter ?? "a").toLowerCase();
    const nameCat = categoryId(writing, 0);
    let cur = writeAnswers(ctx, writing, ADA, { [nameCat]: `${letter}da` });
    cur = writeAnswers(ctx, cur, BEN, { [nameCat]: `${letter}mara` });
    cur = writeAnswers(ctx, cur, PLAY_GM, { [nameCat]: `${letter}lex` });
    cur = advance(ctx, cur);
    expect(cur.phase).toBe("review");
    const demoted = noError(
      handleParticipantChange(ctx, cur, {
        type: "gm_changed",
        participantId: PLAY_GM.id,
        isGm: true,
        gmMode: "moderating",
      }),
    );
    expect(demoted.phase).toBe("review");
    return { ctx, state: demoted, nameCat };
  }

  it("lets peers challenge and veto-strike a locked-in playing GM who switched to moderating mid-review", () => {
    const { ctx, state, nameCat } = setupDemotedPlayingGm();
    const before = viewOf(state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (row) => row.participantId === PLAY_GM.id,
    );
    expect(before?.hasAnswer).toBe(true);
    expect(before?.struck).toBe(false);

    const flagged = act(ctx, state, actorOf(ADA), {
      type: "flag_answer",
      targetParticipantId: PLAY_GM.id,
      categoryId: nameCat,
    });
    expect(flagged.error).toBeUndefined();
    const voted = act(ctx, flagged.state, actorOf(BEN), {
      type: "vote_veto",
      targetParticipantId: PLAY_GM.id,
      categoryId: nameCat,
      vote: "strike",
    });
    expect(voted.error).toBeUndefined();
    const after = viewOf(voted.state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (row) => row.participantId === PLAY_GM.id,
    );
    expect(after?.strikes).toBe(2);
    expect(after?.vetoStruck).toBe(true);
    expect(after?.struck).toBe(true);
    expect(after?.points).toBe(0);
  });

  it("lets a moderating GM toggle-strike a locked-in playing GM's answer after they switch mid-review", () => {
    const { ctx, state, nameCat } = setupDemotedPlayingGm();
    const struck = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_toggle_strike",
      targetParticipantId: PLAY_GM.id,
      categoryId: nameCat,
    });
    expect(struck.error).toBeUndefined();
    const row = viewOf(struck.state, viewerOf(ADA)).reviewBoard?.categories[0]?.answers.find(
      (answer) => answer.participantId === PLAY_GM.id,
    );
    expect(row?.gmStruck).toBe(true);
    expect(row?.struck).toBe(true);
    expect(row?.points).toBe(0);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 5 regression fixes                                                    */
/* -------------------------------------------------------------------------- */

describe("Round 5 regressions", () => {
  it("opens review on resume when the remaining connected competitor is already locked in (R5-04)", () => {
    const { ctx, state } = startWriting([ADA, BEN, MOD_GM], { packId: CLASSIC_PACK });
    const nameCat = categoryId(state, 0);
    const adaLocked = lockIn(ctx, writeAnswers(ctx, state, ADA, { [nameCat]: "Ada" }), ADA);
    expect(adaLocked.phase).toBe("writing");

    const paused = noError(act(ctx, adaLocked, actorOf(MOD_GM), { type: "pause_timer" }));
    expect(paused.paused).toBe(true);

    // BEN disconnects while paused: every remaining connected competitor is locked in.
    const benGone = noError(
      handleParticipantChange(ctx, paused, { type: "disconnected", participantId: "ben" }),
    );
    expect(benGone.phase).toBe("writing");
    expect(benGone.paused).toBe(true);

    const resumed = act(ctx, benGone, actorOf(MOD_GM), { type: "resume_timer" });
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.phase).toBe("review");
    expect(resumed.state.paused).toBe(false);
    expect((resumed.effects ?? []).some((effect) => effect.type === "resume_timer")).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("NPAT post-podium roster guards", () => {
  function playToPodium() {
    const { ctx, state } = start([ADA, BEN, MOD_GM], {
      roundCount: 3,
      packId: CLASSIC_PACK,
    });
    let current = advance(ctx, state); // letter_spin round 1
    for (let round = 0; round < 3; round += 1) {
      expect(current.phase).toBe("letter_spin");
      current = advance(ctx, current); // writing
      if (round === 0) {
        const letter = (current.currentLetter ?? "a").toLowerCase();
        current = writeAnswers(ctx, current, ADA, {
          [categoryId(current, 0)]: `${letter}da`,
        });
      }
      current = advance(ctx, current); // review
      current = advance(ctx, current); // round_scores
      if (round < 2) current = advance(ctx, current);
    }
    current = advance(ctx, current); // final_podium
    expect(current.phase).toBe("final_podium");
    return { ctx, state: current };
  }

  it("does not insert a post-podium late joiner or moderator into standings (QA7-02)", () => {
    const { ctx, state } = playToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(ctx, state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
    expect(joined.roster.find((p) => p.id === "late")?.competing).toBe(false);
    expect(joined.participantScores.late).toBeUndefined();
    expect(getLeaderboard(joined).entries.map((e) => e.id)).not.toContain("late");
    expect(viewOf(joined, viewerOf(ADA)).podium?.entries.map((e) => e.participantId)).not.toContain(
      "late",
    );

    const updated = handleParticipantChange(ctx, joined, {
      type: "profile_updated",
      participant: participant("late2", { nickname: "Late Two" }),
    }).state;
    expect(getLeaderboard(updated).entries.map((e) => e.id)).not.toContain("late2");

    const gmPlaying = handleParticipantChange(ctx, updated, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    }).state;
    expect(gmPlaying.roster.find((p) => p.id === "gm-mod")?.competing).toBe(false);
    expect(gmPlaying.participantScores["gm-mod"]).toBeUndefined();
    expect(getLeaderboard(gmPlaying).entries.map((e) => e.id)).not.toContain("gm-mod");
  });

  it("refreshes stored podium on profile_updated and gm_changed without re-committing (R7-02)", () => {
    const { ctx, state } = playToPodium();
    expect(state.podium?.winnerLabel).toBe("Ada");

    const renamed = handleParticipantChange(ctx, state, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Ada Lovelace" },
    });
    expect((renamed.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(renamed.state.podium?.winnerLabel).toBe("Ada Lovelace");
    expect(renamed.state.podium?.summary).toContain("Ada Lovelace");

    const demoted = handleParticipantChange(ctx, renamed.state, {
      type: "gm_changed",
      participantId: "ben",
      isGm: true,
      gmMode: "moderating",
    });
    expect((demoted.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(demoted.state.podium?.entries.map((e) => e.participantId)).toEqual(["ada"]);
  });
});
