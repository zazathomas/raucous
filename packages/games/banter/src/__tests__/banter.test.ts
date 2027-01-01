import type { BanterPrompt, ContentPackFull, ContentPackMeta } from "@raucous/shared";
import { BanterPromptSchema } from "@raucous/shared";
import type {
  ContentPackProvider,
  GameActor,
  GameContext,
  GameParticipant,
  StateViewer,
} from "@raucous/game-sdk";
import { describe, expect, it } from "vitest";

import * as rootExports from "../index.js";
import type { BanterAction, BanterConfig, BanterView } from "../shared/index.js";
import {
  BANTER_BLANK_ANSWER_PLACEHOLDER,
  BANTER_DEFAULT_PACK_IDS,
  BANTER_GAME_ID,
  BANTER_KNOCKOUT_BONUS,
  BANTER_MANIFEST,
  BANTER_MAX_ANSWER_LENGTH,
  BANTER_POINTS_PER_VOTE,
  BANTER_VOTING_TIMER_ID,
  BANTER_WRITING_TIMER_ID,
  BanterActionSchema,
  BanterConfigSchema,
  DEFAULT_BANTER_CONFIG,
  banterMatchupKindLabel,
  banterMatchupModeLabel,
  banterMultiplierFor,
  banterPerVotePoints,
  banterResolveMatchupKind,
  banterRoundTypeFor,
  banterRoundTypeLabel,
  banterVotingNotice,
  sanitizeBanterCaption,
} from "../shared/index.js";
import {
  BANTER_BUILTIN_PACKS,
  BANTER_BUILTIN_PACK_IDS,
  banterServerModule,
} from "../server/index.js";
import {
  buildDuelGroups,
  createInitialState,
  getLeaderboard,
  handleAction,
  handleParticipantChange,
  handleTimer,
  isFinished,
  projectState,
} from "../server/engine.js";
import type { BanterState } from "../server/engine.js";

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
const EVI = participant("evi", { nickname: "Evi", avatarColor: "plum", avatarIcon: "op_bass" });
const OBI = participant("obi", { nickname: "Obi", avatarColor: "pine", avatarIcon: "op_gizmo" });
const KAY = participant("kay", { nickname: "Kay", avatarColor: "indigo", avatarIcon: "op_luna" });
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

const SINGLE_PACK = "builtin-banter-lagos";

function toMeta(pack: ContentPackFull): ContentPackMeta {
  const { items: _items, ...meta } = pack;
  return meta;
}

function makeCtx(
  participants: readonly GameParticipant[],
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): GameContext {
  const allPacks = options.packs ?? BANTER_BUILTIN_PACKS;
  const packById = new Map(allPacks.map((p) => [p.id, p] as const));
  const provider: ContentPackProvider = {
    getPack: (packId) => packById.get(packId) ?? null,
    listPacks: (gameId) => allPacks.filter((p) => p.gameId === gameId).map(toMeta),
  };
  return {
    roomId: "room-test",
    roomCode: "BNTR",
    now: 1_700_000_000_000,
    random: options.random ?? seededRandom(42),
    participants,
    packs: provider,
  };
}

function parseConfig(partial: Partial<BanterConfig> = {}): BanterConfig {
  return BanterConfigSchema.parse({ ...DEFAULT_BANTER_CONFIG, ...partial });
}

function start(
  participants: readonly GameParticipant[],
  configPartial: Partial<BanterConfig> = {},
  options: { packs?: readonly ContentPackFull[]; random?: () => number } = {},
): { ctx: GameContext; state: BanterState; config: BanterConfig } {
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

function customPack(
  id: string,
  prompts: ReadonlyArray<{ prompt: string; roundType?: "standard" | "final"; category?: string }>,
  overrides: Partial<ContentPackFull<BanterPrompt>> = {},
): ContentPackFull<BanterPrompt> {
  const items: BanterPrompt[] = prompts.map((entry, index) => ({
    id: `${id}-${index + 1}`,
    prompt: entry.prompt,
    category: entry.category ?? "Custom",
    roundType: entry.roundType ?? "standard",
  }));
  return {
    id,
    gameId: BANTER_GAME_ID,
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
    ...overrides,
  };
}

function act(ctx: GameContext, state: BanterState, actor: GameActor, action: BanterAction) {
  return handleAction(ctx, state, actor, action);
}

function noError<TState>(result: { state: TState; error?: string }): TState {
  if (result.error) {
    throw new Error(`Unexpected action error: ${result.error}`);
  }
  return result.state;
}

function viewOf(state: BanterState, viewer: StateViewer): BanterView {
  return projectState(state, viewer);
}

/** intro → writing via the GM. No-op when writing already started (Round 2+). */
function openWriting(ctx: GameContext, state: BanterState): BanterState {
  if (state.phase !== "intro") return state;
  const started = act(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
  return noError(started);
}

/** Submit a caption for every assigned player with a prompt open. */
function submitAllAssigned(
  ctx: GameContext,
  state: BanterState,
  players: readonly GameParticipant[],
  textFor: (player: GameParticipant, promptIndex: number) => string = (player) =>
    `${player.nickname} punchline`,
): BanterState {
  let current = state;
  for (const player of players) {
    if (current.phase !== "writing") break;
    const view = viewOf(current, viewerOf(player));
    if (view.myPrompts.length === 0) continue;
    for (const prompt of view.myPrompts) {
      if (current.phase !== "writing") break;
      current = noError(
        act(ctx, current, actorOf(player), {
          type: "submit_caption",
          text: textFor(player, prompt.matchupIndex),
        }),
      );
    }
  }
  return current;
}

/**
 * Drive voting for the current round: every eligible player casts a vote chosen
 * by `chooser` (returns a caption to pick, or undefined to skip), then the GM
 * advances through reveals to `round_scores`.
 */
function runVoting(
  ctx: GameContext,
  state: BanterState,
  players: readonly GameParticipant[],
  chooser: (
    voting: NonNullable<BanterView["voting"]>,
    voter: GameParticipant,
  ) => NonNullable<BanterView["voting"]>["captions"][number] | undefined,
): BanterState {
  let current = state;
  let guard = 0;
  while (
    (current.phase === "voting" || current.phase === "matchup_reveal") &&
    guard < 200
  ) {
    guard += 1;
    if (current.phase === "voting") {
      for (const player of players) {
        if (current.phase !== "voting") break;
        const view = viewOf(current, viewerOf(player));
        if (!view.voting || !view.voting.canVote) continue;
        const pick = chooser(view.voting, player);
        if (!pick) continue;
        current = noError(
          act(ctx, current, actorOf(player), {
            type: "vote_caption",
            captionId: pick.captionId,
          }),
        );
      }
      if (current.phase === "voting") {
        // Reveal with the votes gathered so far.
        current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
      }
    }
    if (current.phase === "matchup_reveal") {
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
  }
  return current;
}

/** Play a whole round (assumes state is intro), returning to `round_scores` or podium. */
function playRound(
  ctx: GameContext,
  state: BanterState,
  players: readonly GameParticipant[],
  options: {
    textFor?: (player: GameParticipant, promptIndex: number) => string;
    chooser?: (
      voting: NonNullable<BanterView["voting"]>,
      voter: GameParticipant,
    ) => NonNullable<BanterView["voting"]>["captions"][number] | undefined;
  } = {},
): BanterState {
  let current = openWriting(ctx, state);
  current = submitAllAssigned(ctx, current, players, options.textFor);
  if (current.phase === "writing") {
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
  }
  const chooser =
    options.chooser ??
    ((voting, voter) => {
      const optionsList = voting.captions.filter((c) => !c.isBlank && !c.isOwn);
      // Deterministic: always pick the first eligible caption.
      void voter;
      return optionsList[0];
    });
  return runVoting(ctx, current, players, chooser);
}

function nextRound(ctx: GameContext, state: BanterState): BanterState {
  return noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_next" }));
}

/** Every player's view JSON must never contain the given names. */
function expectNoNames(view: unknown, names: readonly string[]): void {
  const json = JSON.stringify(view);
  for (const name of names) {
    expect(json).not.toContain(name);
  }
}

/* -------------------------------------------------------------------------- */
/* 1. Manifest, config & action schemas                                       */
/* -------------------------------------------------------------------------- */

describe("Banter Battle manifest & schemas", () => {
  it("exposes the required manifest contract", () => {
    expect(BANTER_MANIFEST).toEqual({
      id: "banter",
      name: "Banter Battle",
      tagline: "Write the funniest punchline — room votes the winner",
      description:
        "Quick-fire caption and comeback clashes. Auto-scales from All-In tables (3–4 players) to 1v1 duels (5+ players), ending in a double-points Grand Finale. Includes Naija Banter and Global Banter editions.",
      icon: "zap",
      accentColor: "#8A3B6B",
      minPlayers: 3,
      maxPlayers: 24,
      supportsLeaderboard: true,
      supportsTeams: false,
      supportsBigScreen: true,
      supportsPlayingGm: true,
      rules: [
        "Write the funniest punchline for your prompt before the timer runs out.",
        "Vote for the caption that cracked you up — you can't vote for your own.",
        "Every vote earns +100 points; the Grand Finale doubles vote points (bonuses stay fixed).",
      ],
    });
  });

  it("re-exports the shared contract from the package root and server module", () => {
    expect(rootExports.BANTER_GAME_ID).toBe("banter");
    expect(rootExports.BANTER_MANIFEST).toBe(BANTER_MANIFEST);
    expect(rootExports.DEFAULT_BANTER_CONFIG.roundCount).toBe(3);
    expect(rootExports.banterPerVotePoints).toBeTypeOf("function");
    expect(banterServerModule.manifest).toBe(BANTER_MANIFEST);
    expect(BANTER_BUILTIN_PACK_IDS).toEqual([
      "builtin-banter-lagos",
      "builtin-banter-home",
      "builtin-banter-dating",
      "builtin-banter-final",
      "builtin-banter-global",
      "builtin-banter-global-final",
    ]);
  });

  it("applies documented default config values", () => {
    const parsed = BanterConfigSchema.parse({});
    expect(parsed).toEqual({
      packIds: [
        "builtin-banter-lagos",
        "builtin-banter-home",
        "builtin-banter-dating",
        "builtin-banter-final",
      ],
      roundCount: 3,
      writeSeconds: 50,
      voteSeconds: 20,
      matchupMode: "auto",
    });
    expect(DEFAULT_BANTER_CONFIG).toEqual(parsed);
    expect(DEFAULT_BANTER_CONFIG.packIds).toEqual([...BANTER_DEFAULT_PACK_IDS]);
  });

  it("rejects out-of-range config values", () => {
    expect(BanterConfigSchema.safeParse({ roundCount: 1 }).success).toBe(false);
    expect(BanterConfigSchema.safeParse({ roundCount: 5 }).success).toBe(false);
    expect(BanterConfigSchema.safeParse({ writeSeconds: 34 }).success).toBe(false);
    expect(BanterConfigSchema.safeParse({ writeSeconds: 91 }).success).toBe(false);
    expect(BanterConfigSchema.safeParse({ voteSeconds: 14 }).success).toBe(false);
    expect(BanterConfigSchema.safeParse({ voteSeconds: 31 }).success).toBe(false);
    expect(BanterConfigSchema.safeParse({ matchupMode: "chaos" }).success).toBe(false);
  });

  it("validates the action schema", () => {
    expect(
      BanterActionSchema.safeParse({ type: "submit_caption", text: "jollof forever" }).success,
    ).toBe(true);
    expect(BanterActionSchema.safeParse({ type: "vote_caption", captionId: "cap-1" }).success).toBe(
      true,
    );
    expect(BanterActionSchema.safeParse({ type: "gm_next" }).success).toBe(true);
    expect(BanterActionSchema.safeParse({ type: "gm_pause_toggle" }).success).toBe(true);

    expect(BanterActionSchema.safeParse({ type: "submit_caption", text: "x".repeat(141) }).success).toBe(
      false,
    );
    expect(BanterActionSchema.safeParse({ type: "vote_caption", captionId: "" }).success).toBe(false);
    expect(BanterActionSchema.safeParse({ type: "unknown" }).success).toBe(false);
  });

  it("exposes pure helper labels and utility values", () => {
    expect(banterRoundTypeFor(0, 3)).toBe("standard");
    expect(banterRoundTypeFor(1, 3)).toBe("standard");
    expect(banterRoundTypeFor(2, 3)).toBe("final");
    expect(banterRoundTypeFor(1, 2)).toBe("final");

    expect(banterMultiplierFor("standard")).toBe(1);
    expect(banterMultiplierFor("final")).toBe(2);
    expect(banterPerVotePoints("standard")).toBe(BANTER_POINTS_PER_VOTE);
    expect(banterPerVotePoints("final")).toBe(200);
    expect(BANTER_KNOCKOUT_BONUS).toBe(250);

    expect(banterMatchupKindLabel("all_in")).toBe("All-In Clash");
    expect(banterMatchupKindLabel("duel")).toBe("1v1 Duel");
    expect(banterMatchupKindLabel("duel", 2)).toBe("1v1 Duel");
    expect(banterMatchupKindLabel("duel", 3)).toBe("3-Way Clash");
    expect(banterRoundTypeLabel("final")).toContain("2×");
    expect(banterMatchupModeLabel("auto")).toContain("Auto");

    expect(sanitizeBanterCaption("  hello   world  ")).toBe("hello world");
    expect(sanitizeBanterCaption("x".repeat(200))).toHaveLength(BANTER_MAX_ANSWER_LENGTH);
  });
});

/* -------------------------------------------------------------------------- */
/* 2. Built-in packs                                                          */
/* -------------------------------------------------------------------------- */

describe("Banter built-in prompt packs", () => {
  it("ships six curated packs with 235 validated prompts", () => {
    expect(BANTER_BUILTIN_PACKS).toHaveLength(6);
    const expected = [
      {
        id: "builtin-banter-lagos",
        title: "Lagos & Everyday Madness",
        category: "Naija Banter",
        roundType: "standard",
        count: 45,
      },
      {
        id: "builtin-banter-home",
        title: "Nigerian Parents & Aunties",
        category: "Naija Banter",
        roundType: "standard",
        count: 45,
      },
      {
        id: "builtin-banter-dating",
        title: "Love, Talking Stages & Soft Life",
        category: "Naija Banter",
        roundType: "standard",
        count: 45,
      },
      {
        id: "builtin-banter-final",
        title: "Grand Finale Showdowns",
        category: "Naija Banter",
        roundType: "final",
        count: 30,
      },
      {
        id: "builtin-banter-global",
        title: "Global Party Captions",
        category: "Global Banter",
        roundType: "standard",
        count: 45,
      },
      {
        id: "builtin-banter-global-final",
        title: "Global Grand Finale",
        category: "Global Banter",
        roundType: "final",
        count: 25,
      },
    ] as const;

    let total = 0;
    const seenIds = new Set<string>();
    const seenTexts = new Set<string>();

    BANTER_BUILTIN_PACKS.forEach((pack, index) => {
      const spec = expected[index]!;
      expect(pack.id).toBe(spec.id);
      expect(pack.title).toBe(spec.title);
      expect(pack.category).toBe(spec.category);
      expect(pack.gameId).toBe("banter");
      expect(pack.isBuiltin).toBe(true);
      expect(pack.items).toHaveLength(spec.count);
      expect(pack.itemCount).toBe(spec.count);
      total += pack.items.length;

      for (const raw of pack.items) {
        const parsed = BanterPromptSchema.safeParse(raw);
        expect(parsed.success).toBe(true);
        if (!parsed.success) continue;
        expect(parsed.data.roundType).toBe(spec.roundType);
        expect(parsed.data.prompt.trim().length).toBeGreaterThan(10);
        expect(parsed.data.category.trim().length).toBeGreaterThan(0);
        expect(seenIds.has(parsed.data.id)).toBe(false);
        seenIds.add(parsed.data.id);
        const key = parsed.data.prompt.toLowerCase();
        expect(seenTexts.has(key)).toBe(false);
        seenTexts.add(key);
      }
    });

    expect(total).toBe(235);
    const categories = new Set(BANTER_BUILTIN_PACKS.map((pack) => pack.category));
    expect(categories.has("Naija Banter")).toBe(true);
    expect(categories.has("Global Banter")).toBe(true);
  });

  it("keeps every prompt across all built-in packs unique after normalisation", () => {
    const seenPromptKeys = new Map<string, string>();
    const seenItemIds = new Set<string>();

    for (const pack of BANTER_BUILTIN_PACKS) {
      expect(pack.itemCount).toBe(pack.items.length);
      expect(pack.items.length).toBeGreaterThanOrEqual(25);
      const expectedRoundType = pack.id.includes("final") ? "final" : "standard";
      expect(pack.items.every((item) => item.roundType === expectedRoundType)).toBe(true);

      pack.items.forEach((raw, index) => {
        const parsed = BanterPromptSchema.safeParse(raw);
        expect(parsed.success).toBe(true);
        if (!parsed.success) return;
        const item = parsed.data;

        expect(item.id).toBe(`${pack.id}-${String(index + 1).padStart(2, "0")}`);
        expect(seenItemIds.has(item.id)).toBe(false);
        seenItemIds.add(item.id);

        expect(item.category.trim().length).toBeGreaterThan(0);
        expect(item.prompt.trim().length).toBeGreaterThan(10);

        const key = item.prompt
          .toLowerCase()
          .replace(/[\u2018\u2019]/g, "'")
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
        expect(key.length).toBeGreaterThan(0);
        const existingOwner = seenPromptKeys.get(key);
        expect(existingOwner, `Duplicate prompt in ${pack.id}: "${item.prompt}"`).toBeUndefined();
        seenPromptKeys.set(key, `${pack.id}/${item.id}`);
      });
    }

    expect(seenItemIds.size).toBe(235);
    expect(seenPromptKeys.size).toBe(235);
  });

  it("includes the signature prompts called out in the spec", () => {
    const allPrompts = BANTER_BUILTIN_PACKS.flatMap((pack) => pack.items.map((item) => item.prompt));
    const required = [
      "POV: You paid ₦45k for pasta on VI and the waiter brings three strands. Your first words:",
      "NEPA brought light just long enough for ______.",
      "Lagos traffic on Third Mainland Bridge gave me enough time to ______.",
      "The Danfo conductor refused to give you ₦200 change, so you told him ______.",
      "Soft life in Abuja is when your Bolt arrives before ______.",
      "Your Lagos house agent calls a tiny room with no window '______'.",
      "Mummy said, 'We’re leaving the party now.' Translation: ______.",
      "Aunty said she’s not judging your outfit. Her eyes said ______.",
      "You opened the ice-cream tub in Mummy's freezer and found something even worse than stew:",
      "The family WhatsApp group went dead silent after Cousin posted ______.",
      "Worst excuse to tell a Nigerian dad when you walk in at 2:14am:",
      "The boarding-school hostel prefect found your contraband stash and said ______.",
      "The quickest way to end a Lagos talking stage in one text:",
      "Dad heard your date's job title and started the interrogation with ______.",
      "They said 'I'm outside' on a first date — what they actually meant:",
      "A Detty December romance lasted 11 days. The breakup text said ______.",
      "What your bank app silently thinks when you order another round at the lounge:",
      "The new 11th Commandment specifically for Nigerian house parties:",
      "Pitch a 2026 Nollywood blockbuster in one chaotic sentence:",
      "If Nigeria won the World Cup tomorrow, the very first thing that happens on Lagos streets:",
      "The real reason the DJ played one Afrobeats track and Uncle's knees immediately gave up:",
    ];
    for (const prompt of required) {
      expect(allPrompts).toContain(prompt);
    }
  });

  it("only uses standard prompts in standard packs and final prompts in finale packs", () => {
    for (const pack of BANTER_BUILTIN_PACKS.filter((p) => !p.id.includes("final"))) {
      expect(pack.items.every((item) => item.roundType === "standard")).toBe(true);
    }
    const finalPacks = BANTER_BUILTIN_PACKS.filter((p) => p.id.includes("final"));
    expect(finalPacks.length).toBeGreaterThan(0);
    for (const finalPack of finalPacks) {
      expect(finalPack.items.every((item) => item.roundType === "final")).toBe(true);
    }
  });

  it("completes missing standard/final prompts from the same edition instead of injecting Naija packs", () => {
    const globalStandardOnly = start(
      [ADA, BEN, CY],
      { packIds: ["builtin-banter-global"], roundCount: 2 },
    );
    expect(globalStandardOnly.state.packTitles).toEqual([
      "Global Party Captions",
      "Global Grand Finale",
    ]);
    const finalDecks = globalStandardOnly.state.decks.filter((deck) => deck.roundType === "final");
    expect(finalDecks.length).toBeGreaterThan(0);
    expect(finalDecks.every((deck) => deck.packId === "builtin-banter-global-final")).toBe(true);

    const globalFinalOnly = start(
      [ADA, BEN, CY],
      { packIds: ["builtin-banter-global-final"], roundCount: 2 },
    );
    expect(globalFinalOnly.state.packTitles).toEqual([
      "Global Grand Finale",
      "Global Party Captions",
    ]);
    const standardDecks = globalFinalOnly.state.decks.filter(
      (deck) => deck.roundType === "standard",
    );
    expect(standardDecks.length).toBeGreaterThan(0);
    expect(standardDecks.every((deck) => deck.packId === "builtin-banter-global")).toBe(true);
  });

  it("ships Naija Banter and Global Banter editions", () => {
    const naija = BANTER_BUILTIN_PACKS.filter((pack) => pack.category === "Naija Banter");
    const global = BANTER_BUILTIN_PACKS.filter((pack) => pack.category === "Global Banter");
    expect(naija.map((pack) => pack.id)).toEqual([
      "builtin-banter-lagos",
      "builtin-banter-home",
      "builtin-banter-dating",
      "builtin-banter-final",
    ]);
    expect(global.map((pack) => pack.id)).toEqual([
      "builtin-banter-global",
      "builtin-banter-global-final",
    ]);
    expect(naija.reduce((sum, pack) => sum + pack.items.length, 0)).toBe(165);
    expect(global.reduce((sum, pack) => sum + pack.items.length, 0)).toBe(70);
  });
});

/* -------------------------------------------------------------------------- */
/* 3. Pairing & format resolution                                             */
/* -------------------------------------------------------------------------- */

describe("pairing algorithm & matchup mode resolution", () => {
  it("resolves auto mode to All-In for 3–4 players and duels for 5+", () => {
    expect(banterResolveMatchupKind("auto", 3, "standard")).toBe("all_in");
    expect(banterResolveMatchupKind("auto", 4, "standard")).toBe("all_in");
    expect(banterResolveMatchupKind("auto", 5, "standard")).toBe("duel");
    expect(banterResolveMatchupKind("auto", 8, "standard")).toBe("duel");
  });

  it("always forces the Final Round to All-In and respects explicit modes", () => {
    expect(banterResolveMatchupKind("auto", 8, "final")).toBe("all_in");
    expect(banterResolveMatchupKind("duels", 8, "final")).toBe("all_in");
    expect(banterResolveMatchupKind("all_in", 8, "standard")).toBe("all_in");
    expect(banterResolveMatchupKind("duels", 5, "standard")).toBe("duel");
    expect(banterResolveMatchupKind("duels", 4, "standard")).toBe("duel");
    // Fewer than 4 players can't run duels (authors would leave zero voters).
    expect(banterResolveMatchupKind("duels", 3, "standard")).toBe("all_in");
    expect(banterResolveMatchupKind("duels", 2, "standard")).toBe("all_in");
  });

  it("pairs even counts into 1v1 duels and odd counts into duels plus one 3-way", () => {
    const sizes = (n: number, seed: number): number[] => {
      const players = Array.from({ length: n }, (_, i) => `p${i + 1}`);
      return buildDuelGroups(players, seededRandom(seed))
        .map((group) => group.length)
        .sort((a, b) => a - b);
    };
    expect(sizes(4, 1)).toEqual([2, 2]);
    expect(sizes(5, 1)).toEqual([2, 3]);
    expect(sizes(6, 2)).toEqual([2, 2, 2]);
    expect(sizes(7, 3)).toEqual([2, 2, 3]);
    expect(sizes(8, 4)).toEqual([2, 2, 2, 2]);
    expect(sizes(9, 5)).toEqual([2, 2, 2, 3]);
  });

  it("never leaves an idle writer: every player appears in exactly one group", () => {
    const players = Array.from({ length: 7 }, (_, i) => `p${i + 1}`);
    const groups = buildDuelGroups(players, seededRandom(99));
    const flat = groups.flat();
    expect(flat).toHaveLength(players.length);
    expect(new Set(flat)).toEqual(new Set(players));
    expect(groups.some((group) => group.length === 3)).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* 4. Initial state & intro                                                   */
/* -------------------------------------------------------------------------- */

describe("initial state & intro phase", () => {
  it("starts in intro with default 3 rounds: 2 standard + 1 finale", () => {
    const { state } = start([ADA, BEN, CY]);
    expect(state.phase).toBe("intro");
    expect(state.roundIndex).toBe(0);
    expect(state.totalRounds).toBe(3);
    expect(state.roundType).toBe("standard");
    expect(state.matchupMode).toBe("all_in");
    expect(state.matchups).toEqual([]);
    expect(state.currentMatchupIndex).toBe(-1);
    expect(state.paused).toBe(false);
    expect(state.participantScores).toEqual({});
    expect(state.committed).toBe(false);
    expect(isFinished(state)).toBe(false);

    const view = viewOf(state, viewerOf(ADA));
    expect(view.phase).toBe("intro");
    expect(view.roundNumber).toBe(1);
    expect(view.totalRounds).toBe(3);
    expect(view.roundType).toBe("standard");
    expect(view.roundMultiplier).toBe(1);
    expect(view.isCompeting).toBe(true);
    expect(view.isModerating).toBe(false);
    expect(view.canActAsGm).toBe(false);
    expect(view.myPrompts).toEqual([]);
    expect(view.voting).toBeNull();
    expect(view.matchupReveal).toBeNull();
    expect(view.roundSummary).toBeNull();
    expect(view.podium).toBeNull();
    expect(view.moderatorMatchups).toBeNull();
    expect(view.moderatorVoting).toBeNull();
  });

  it("keeps the finale round marked 2× and All-In even with 8 players", () => {
    const players = [ADA, BEN, CY, DEE, EVI, OBI, KAY, PLAY_GM];
    const { state } = start(players, { roundCount: 3 });
    expect(state.matchupMode).toBe("duel");
    expect(state.roundType).toBe("standard");

    const finalKind = banterResolveMatchupKind(state.config.matchupMode, players.length, "final");
    expect(finalKind).toBe("all_in");
    const finalView = { roundType: "final" as const };
    expect(banterMultiplierFor(finalView.roundType)).toBe(2);
  });

  it("only a GM can advance from intro and start writing schedules the writing timer", () => {
    const { ctx, state } = start([ADA, BEN, CY], { writeSeconds: 50 });
    const denied = act(ctx, state, actorOf(ADA), { type: "gm_next" });
    expect(denied.error).toBeTruthy();
    expect(denied.state).toBe(state);

    const started = act(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("writing");
    expect(started.effects).toContainEqual({
      type: "schedule_timer",
      timerId: BANTER_WRITING_TIMER_ID,
      durationMs: 50_000,
      label: "Writing timer",
    });
    expect(started.effects).toContainEqual({
      type: "cue_sound",
      cue: "turn_start",
      audience: "all",
    });
    expect(started.state.matchups).toHaveLength(1);
    const matchup = started.state.matchups[0]!;
    expect(matchup.kind).toBe("all_in");
    expect(new Set(matchup.authorIds)).toEqual(new Set(["ada", "ben", "cy"]));
    expect(matchup.prompt.roundType).toBe("standard");
    expect(matchup.prompt.prompt.length).toBeGreaterThan(10);
    expect(matchup.captionSlots).toHaveLength(3);
    expect(new Set(matchup.captionSlots.map((slot) => slot.captionId)).size).toBe(3);
    for (const slot of matchup.captionSlots) {
      expect(["ada", "ben", "cy"]).not.toContain(slot.captionId);
      expect(slot.captionId).not.toBe(slot.authorId);
    }
  });

  it("ignores a stale expectedPhase on gm_next so a double-tap cannot skip a phase", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    expect(state.phase).toBe("intro");

    const stale = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "writing",
    });
    expect(stale.error).toBeUndefined();
    expect(stale.state).toBe(state);
    expect(stale.effects).toBeUndefined();
    expect(stale.state.phase).toBe("intro");

    // A matching expectedPhase still advances normally.
    const fresh = act(ctx, state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "intro",
    });
    expect(fresh.error).toBeUndefined();
    expect(fresh.state.phase).toBe("writing");

    // Replaying the intro action while already writing is a safe no-op.
    const replay = act(ctx, fresh.state, actorOf(MOD_GM), {
      type: "gm_next",
      expectedPhase: "intro",
    });
    expect(replay.error).toBeUndefined();
    expect(replay.state).toBe(fresh.state);
    expect(replay.state.phase).toBe("writing");
  });

  it("playing GMs compete but never gain moderator-only visibility", () => {
    const { ctx, state } = start([ADA, BEN, CY, PLAY_GM, MOD_GM]);
    const writing = openWriting(ctx, state);
    const view = viewOf(writing, viewerOf(PLAY_GM));
    expect(view.isCompeting).toBe(true);
    expect(view.isModerating).toBe(false);
    expect(view.canActAsGm).toBe(true);
    expect(view.myPrompts).toHaveLength(1);
    expect(view.moderatorMatchups).toBeNull();
    expect(view.moderatorVoting).toBeNull();

    const modView = viewOf(writing, viewerOf(MOD_GM));
    expect(modView.isCompeting).toBe(false);
    expect(modView.isModerating).toBe(true);
    expect(modView.myPrompts).toEqual([]);
    expect(modView.moderatorMatchups).toHaveLength(1);
    expect(modView.moderatorMatchups?.[0]?.authors.map((a) => a.participantId).sort()).toEqual(
      ["ada", "ben", "cy", "gm-play"].sort(),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* 5. Writing phase & submission rules                                        */
/* -------------------------------------------------------------------------- */

describe("writing phase & caption submission", () => {
  function openAllIn(players: readonly GameParticipant[], config: Partial<BanterConfig> = {}) {
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], ...config });
    return { ctx, state: openWriting(ctx, state) };
  }

  it("shows each player only their own assigned prompt and draft", () => {
    const { state } = openAllIn([ADA, BEN, CY]);
    const adaView = viewOf(state, viewerOf(ADA));
    expect(adaView.myPrompts).toHaveLength(1);
    const prompt = adaView.myPrompts[0]!;
    expect(prompt.submitted).toBe(false);
    expect(prompt.caption).toBe("");
    expect(prompt.maxLength).toBe(BANTER_MAX_ANSWER_LENGTH);
    expect(prompt.matchupIndex).toBe(0);
    expect(adaView.writingProgress).toMatchObject({
      submittedCount: 0,
      assignedCount: 3,
      connectedCount: 3,
      myAssigned: true,
      mySubmitted: false,
    });

    // Stage sees progress counts only — never prompt text, captions, or names.
    const stageView = viewOf(state, STAGE_VIEWER);
    expect(stageView.writingProgress).toMatchObject({
      submittedCount: 0,
      assignedCount: 3,
      connectedCount: 3,
      myAssigned: false,
      mySubmitted: false,
    });
    expect(stageView.myPrompts).toEqual([]);
    expect(stageView.moderatorMatchups).toBeNull();
    expect(JSON.stringify(stageView)).not.toContain(prompt.prompt.prompt);
    expectNoNames(stageView, ["Ada", "Ben", "Cy"]);
  });

  it("rejects submissions from moderators, blanks, overlong text, and wrong phases", () => {
    const { ctx, state } = openAllIn([ADA, BEN, CY, MOD_GM]);
    expect(act(ctx, state, actorOf(MOD_GM), { type: "submit_caption", text: "hello" }).error).toBeTruthy();
    expect(act(ctx, state, actorOf(ADA), { type: "submit_caption", text: "   " }).error).toBeTruthy();
    expect(
      act(ctx, state, actorOf(ADA), {
        type: "submit_caption",
        text: "x".repeat(BANTER_MAX_ANSWER_LENGTH + 1),
      }).error,
    ).toBeTruthy();
    expect(act(ctx, state, actorOf(ADA), { type: "submit_caption", text: "x".repeat(140) }).error).toBeUndefined();

    const introState = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] }).state;
    expect(act(ctx, introState, actorOf(ADA), { type: "submit_caption", text: "hello" }).error).toBeTruthy();
  });

  it("trims, collapses whitespace, and allows edits until writing closes", () => {
    const { ctx, state } = openAllIn([ADA, BEN, CY]);
    const first = noError(
      act(ctx, state, actorOf(ADA), { type: "submit_caption", text: "  three   strands  of pasta  " }),
    );
    expect(first.phase).toBe("writing");
    const view1 = viewOf(first, viewerOf(ADA));
    expect(view1.myPrompts[0]?.caption).toBe("three strands of pasta");
    expect(view1.myPrompts[0]?.submitted).toBe(true);
    expect(view1.writingProgress?.submittedCount).toBe(1);
    expect(viewOf(first, viewerOf(BEN)).writingProgress?.submittedCount).toBe(1);

    const second = noError(
      act(ctx, first, actorOf(ADA), { type: "submit_caption", text: "three strands plus pepper" }),
    );
    const view2 = viewOf(second, viewerOf(ADA));
    expect(view2.myPrompts[0]?.caption).toBe("three strands plus pepper");
    expect(view2.writingProgress?.submittedCount).toBe(1);
    // Nobody else's view leaks the caption text.
    const benJson = JSON.stringify(viewOf(second, viewerOf(BEN)));
    expect(benJson).not.toContain("three strands plus pepper");
    const stageJson = JSON.stringify(viewOf(second, STAGE_VIEWER));
    expect(stageJson).not.toContain("three strands plus pepper");
  });

  it("auto-closes writing into voting once every connected writer submits", () => {
    const { ctx, state: writing } = openAllIn([ADA, BEN, CY]);
    let current = noError(act(ctx, writing, actorOf(ADA), { type: "submit_caption", text: "caption A" }));
    expect(current.phase).toBe("writing");
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "caption B" }));
    expect(current.phase).toBe("writing");
    const last = act(ctx, current, actorOf(CY), { type: "submit_caption", text: "caption C" });
    expect(last.error).toBeUndefined();
    expect(last.state.phase).toBe("voting");
    expect(last.effects).toContainEqual({
      type: "schedule_timer",
      timerId: BANTER_VOTING_TIMER_ID,
      durationMs: 20_000,
      label: "Voting timer",
    });
    expect(last.state.matchups[0]?.votes).toEqual({});
  });

  it("ends writing when the writing timer expires, and ignores the timer while paused", () => {
    const { ctx, state } = openAllIn([ADA, BEN, CY], { voteSeconds: 25 });
    const paused = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(paused.paused).toBe(true);
    const pausedResult = act(ctx, paused, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(pausedResult.error).toBeUndefined();
    expect(pausedResult.state.paused).toBe(false);
    expect(pausedResult.effects).toEqual([
      { type: "resume_timer", timerId: BANTER_WRITING_TIMER_ID },
    ]);

    const fromPaused = act(ctx, paused, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(fromPaused.state.paused).toBe(false);
    const rePaused = noError(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(act(ctx, rePaused, actorOf(ADA), { type: "submit_caption", text: "blocked" }).error).toBeTruthy();
    // Timer expiry on a paused round is a no-op.
    const ignored = handleTimer(rePaused, BANTER_WRITING_TIMER_ID);
    expect(ignored.state).toBe(rePaused);

    // Unpaused writing timer closes writing and opens voting once captions exist.
    let withCaptions = noError(
      act(ctx, state, actorOf(ADA), { type: "submit_caption", text: "Ada caption" }),
    );
    withCaptions = noError(
      act(ctx, withCaptions, actorOf(BEN), { type: "submit_caption", text: "Ben caption" }),
    );
    expect(withCaptions.phase).toBe("writing");
    const expired = handleTimer(withCaptions, BANTER_WRITING_TIMER_ID);
    expect(expired.error).toBeUndefined();
    expect(expired.state.phase).toBe("voting");
    expect(expired.effects).toContainEqual({
      type: "schedule_timer",
      timerId: BANTER_VOTING_TIMER_ID,
      durationMs: 25_000,
      label: "Voting timer",
    });
  });

  it("only GMs can pause and only during writing or voting", () => {
    const { ctx, state } = start([ADA, BEN, CY]);
    expect(act(ctx, state, actorOf(MOD_GM), { type: "gm_pause_toggle" }).error).toBeTruthy();
    const writing = openWriting(ctx, state);
    expect(act(ctx, writing, actorOf(ADA), { type: "gm_pause_toggle" }).error).toBeTruthy();
    const paused = act(ctx, writing, actorOf(MOD_GM), { type: "gm_pause_toggle" });
    expect(paused.error).toBeUndefined();
    expect(paused.effects).toEqual([{ type: "pause_timer", timerId: BANTER_WRITING_TIMER_ID }]);
  });
});

/* -------------------------------------------------------------------------- */
/* 6. Voting phase & anonymity                                                */
/* -------------------------------------------------------------------------- */

describe("voting phase & strict anonymity", () => {
  function openVoting(
    players: readonly GameParticipant[],
    config: Partial<BanterConfig> = {},
    captionFor: (p: GameParticipant) => string = (p) => `${p.nickname} caption`,
  ) {
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], ...config });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, players, captionFor);
    if (current.phase === "writing") {
      current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    }
    return { ctx, state: current };
  }

  it("shows captions anonymously during All-In voting", () => {
    const { state } = openVoting([ADA, BEN, CY, DEE]);
    expect(state.phase).toBe("voting");

    const adaVoting = viewOf(state, viewerOf(ADA)).voting!;
    expect(adaVoting).not.toBeNull();
    expect(adaVoting.kind).toBe("all_in");
    expect(adaVoting.matchupIndex).toBe(0);
    expect(adaVoting.matchupCount).toBe(1);
    expect(adaVoting.captions).toHaveLength(4);
    expect(adaVoting.eligibleVoterCount).toBe(4);
    expect(adaVoting.votedCount).toBe(0);
    expect(adaVoting.canVote).toBe(true);
    expect(adaVoting.isAuthor).toBe(true);
    expect(adaVoting.myVoteCaptionId).toBeNull();

    // Caption ids are opaque and never equal participant ids.
    for (const caption of adaVoting.captions) {
      expect(["ada", "ben", "cy", "dee"]).not.toContain(caption.captionId);
    }
    // Only Ada sees her own caption flagged.
    expect(adaVoting.captions.filter((c) => c.isOwn)).toHaveLength(1);
    expect(adaVoting.captions.find((c) => c.isOwn)?.text).toBe("Ada caption");

    // Strictly anonymous: no author fields in any voting payload.
    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(state, viewer);
      const votingJson = JSON.stringify(view.voting);
      expect(votingJson).not.toContain("authorId");
      expect(votingJson).not.toContain("authorName");
      expect(votingJson).not.toContain("avatarColor");
      expect(votingJson).not.toContain("avatarIcon");
      // No participant ids leak via eligibility / vote trackers either.
      expect(view.voting?.eligibleVoterIds).toEqual([]);
      expect(view.voting?.votedParticipantIds).toEqual([]);
    }
    // Ada's view must not reveal other players' author metadata.
    const adaJson = JSON.stringify(viewOf(state, viewerOf(ADA)));
    expect(adaJson).not.toContain("authorId");
    expect(adaJson).not.toContain("authorName");
    // Stage sees no ownership either.
    const stageVoting = viewOf(state, STAGE_VIEWER).voting!;
    expect(stageVoting.captions.every((c) => c.isOwn === false)).toBe(true);
    expect(stageVoting.canVote).toBe(false);
    expect(stageVoting.myVoteCaptionId).toBeNull();
  });

  it("moderating GMs see authors and the live tally; nobody else does", () => {
    const { ctx, state } = openVoting([ADA, BEN, CY, MOD_GM, PLAY_GM]);
    const adaVoting = viewOf(state, viewerOf(ADA)).voting!;
    const target = adaVoting.captions.find((c) => c.text === "Ben caption")!;
    const voted = noError(act(ctx, state, actorOf(ADA), { type: "vote_caption", captionId: target.captionId }));

    const modView = viewOf(voted, viewerOf(MOD_GM));
    expect(modView.moderatorMatchups).not.toBeNull();
    expect(modView.moderatorVoting).not.toBeNull();
    expect(modView.moderatorVoting?.totalVotes).toBe(1);
    expect(modView.moderatorVoting?.captions).toHaveLength(4);
    const benRow = modView.moderatorVoting?.captions.find((c) => c.authorName === "Ben");
    expect(benRow?.voteCount).toBe(1);
    expect(benRow?.voters).toEqual([{ voterId: "ada", voterNickname: "Ada" }]);
    expect(modView.voting?.votedParticipantIds).toEqual(["ada"]);
    expect(modView.voting?.eligibleVoterIds).toHaveLength(4);

    // Players, playing GMs, and the stage never get moderator data.
    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(voted, viewer);
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
      expect(view.voting?.votedCount).toBe(1);
    }
  });

  it("prevents self-votes, blank-caption votes, duplicate votes, and non-player votes", () => {
    const { ctx, state } = openVoting([ADA, BEN, CY, MOD_GM, PLAY_GM]);
    const adaVoting = viewOf(state, viewerOf(ADA)).voting!;
    const own = adaVoting.captions.find((c) => c.isOwn)!;
    const other = adaVoting.captions.find((c) => !c.isOwn)!;

    expect(act(ctx, state, actorOf(ADA), { type: "vote_caption", captionId: own.captionId }).error).toBeTruthy();
    expect(act(ctx, state, actorOf(MOD_GM), { type: "vote_caption", captionId: other.captionId }).error).toBeTruthy();
    expect(act(ctx, state, actorOf(ADA), { type: "vote_caption", captionId: "not-a-caption" }).error).toBeTruthy();

    const firstVote = noError(act(ctx, state, actorOf(ADA), { type: "vote_caption", captionId: other.captionId }));
    expect(act(ctx, firstVote, actorOf(ADA), { type: "vote_caption", captionId: other.captionId }).error).toBeTruthy();

    const introState = start([ADA, BEN, CY]).state;
    expect(act(ctx, introState, actorOf(ADA), { type: "vote_caption", captionId: other.captionId }).error).toBeTruthy();
  });

  it("rejects votes for blank captions", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "only ada wrote" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben wrote too" }));
    // Cy never submits; GM closes writing so Cy's caption is blank.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("voting");

    const adaVoting = viewOf(current, viewerOf(ADA)).voting!;
    const blankCaption = adaVoting.captions.find((c) => c.isBlank)!;
    expect(blankCaption.text).toBe(BANTER_BLANK_ANSWER_PLACEHOLDER);
    expect(act(ctx, current, actorOf(ADA), { type: "vote_caption", captionId: blankCaption.captionId }).error).toBeTruthy();

    // Blank captions can't be voted for, so Cy (the blank author) can vote for any real caption.
    const cyVoting = viewOf(current, viewerOf(CY)).voting!;
    expect(cyVoting.canVote).toBe(true);
    const real = cyVoting.captions.find((c) => !c.isBlank)!;
    expect(noError(act(ctx, current, actorOf(CY), { type: "vote_caption", captionId: real.captionId })).matchups[0]?.votes.cy).toBe(real.captionId);
  });

  it("auto-reveals when the last eligible voter votes", () => {
    const { ctx, state } = openVoting([ADA, BEN, CY]);
    let current = state;
    for (const voter of [ADA, BEN]) {
      const voting = viewOf(current, viewerOf(voter)).voting!;
      const pick = voting.captions.find((c) => !c.isOwn && !c.isBlank)!;
      current = noError(act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }));
      expect(current.phase).toBe("voting");
    }
    const lastVote = act(ctx, current, actorOf(CY), {
      type: "vote_caption",
      captionId: viewOf(current, viewerOf(CY)).voting!.captions.find((c) => !c.isOwn)!.captionId,
    });
    expect(lastVote.error).toBeUndefined();
    expect(lastVote.state.phase).toBe("matchup_reveal");
    expect(lastVote.effects).toContainEqual({ type: "clear_all_timers" });
    expect(lastVote.state.matchups[0]?.reveal?.totalVotes).toBe(3);
  });

  it("reveals with partial votes when the voting timer expires", () => {
    const { ctx, state } = openVoting([ADA, BEN, CY]);
    const voting = viewOf(state, viewerOf(ADA)).voting!;
    const target = voting.captions.find((c) => c.text === "Ben caption")!;
    const voted = noError(act(ctx, state, actorOf(ADA), { type: "vote_caption", captionId: target.captionId }));
    expect(voted.phase).toBe("voting");

    const expired = handleTimer(voted, BANTER_VOTING_TIMER_ID);
    expect(expired.error).toBeUndefined();
    expect(expired.state.phase).toBe("matchup_reveal");
    const reveal = viewOf(expired.state, viewerOf(BEN)).matchupReveal!;
    expect(reveal.totalVotes).toBe(1);
    expect(reveal.entries.find((e) => e.authorName === "Ben")).toMatchObject({
      voteCount: 1,
      pointsAwarded: 100,
    });
    // Paused voting timers don't fire.
    const paused = noError(act(ctx, voted, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    expect(handleTimer(paused, BANTER_VOTING_TIMER_ID).state).toBe(paused);
  });
});

/* -------------------------------------------------------------------------- */
/* 7. Scoring, knockouts & the Grand Finale                                   */
/* -------------------------------------------------------------------------- */

describe("scoring, clean sweeps & the 2× Grand Finale", () => {
  it("awards +100 per vote to the correct authors and marks the winner", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK] });
    let current = playRound(ctx, state, players, {
      textFor: (p) => `${p.nickname} caption`,
      chooser: (voting, voter) => {
        // Ben & Cy vote for Ada's caption; Ada votes for Ben's.
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(current.phase).toBe("round_scores");
    expect(current.participantScores).toMatchObject({ ada: 200, ben: 100 });
    expect(current.participantScores.cy ?? 0).toBe(0);
    expect(current.knockoutTotal).toBe(0);

    // Reveal view from the stored reveal (round_scores includes all reveals).
    const view = viewOf(current, viewerOf(BEN));
    const summary = view.roundSummary!;
    expect(summary.roundNumber).toBe(1);
    expect(summary.multiplier).toBe(1);
    const reveal = summary.matchups[0]!;
    expect(reveal.totalVotes).toBe(3);
    expect(reveal.cleanSweep).toBe(false);
    expect(reveal.winnerAuthorIds).toEqual(["ada"]);
    expect(reveal.winnerNames).toEqual(["Ada"]);
    const adaEntry = reveal.entries.find((e) => e.authorId === "ada")!;
    expect(adaEntry).toMatchObject({
      voteCount: 2,
      votePercent: 67,
      votePoints: 200,
      knockoutBonus: 0,
      pointsAwarded: 200,
      isWinner: true,
      isCleanSweep: false,
    });
    const benEntry = reveal.entries.find((e) => e.authorId === "ben")!;
    expect(benEntry).toMatchObject({ voteCount: 1, votePoints: 100, pointsAwarded: 100, isWinner: false });
    const cyEntry = reveal.entries.find((e) => e.authorId === "cy")!;
    expect(cyEntry).toMatchObject({ voteCount: 0, votePercent: 0, pointsAwarded: 0, isWinner: false });
    // Author names and avatars are public now that the clash is revealed.
    expect(adaEntry.authorName).toBe("Ada");
    expect(adaEntry.avatarColor).toBe("terracotta");
    expect(adaEntry.avatarIcon).toBe("op_shade");

    // Round summary standings & leaderboard.
    expect(summary.standings.map((row) => row.participantId)).toEqual(["ada", "ben", "cy"]);
    expect(summary.roundTopIds).toEqual(["ada"]);
    expect(summary.roundTopPoints).toBe(200);

    const leaderboard = getLeaderboard(current);
    expect(leaderboard.mode).toBe("individual");
    expect(leaderboard.unit).toBe("pts");
    expect(leaderboard.entries.map((e) => e.id)).toEqual(["ada", "ben", "cy"]);
    expect(leaderboard.entries[0]).toMatchObject({
      id: "ada",
      label: "Ada",
      score: 200,
      delta: 200,
      rank: 1,
      badge: "Leading",
    });
    expect(leaderboard.entries[1]).toMatchObject({ id: "ben", score: 100, rank: 2 });
    expect(leaderboard.entries[2]).toMatchObject({ id: "cy", score: 0, rank: 3 });
  });

  it("awards the +250 knockout bonus only when 2+ votes all land on one caption", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, players, (p) => `${p.nickname} caption`);

    // Ben & Cy vote for Ada's caption, then the GM reveals before Ada votes.
    const voting = viewOf(current, viewerOf(BEN)).voting!;
    const adaCaption = voting.captions.find((c) => c.text === "Ada caption")!;
    current = noError(act(ctx, current, actorOf(BEN), { type: "vote_caption", captionId: adaCaption.captionId }));
    const cyVoting = viewOf(current, viewerOf(CY)).voting!;
    const adaCaptionForCy = cyVoting.captions.find((c) => c.text === "Ada caption")!;
    current = noError(act(ctx, current, actorOf(CY), { type: "vote_caption", captionId: adaCaptionForCy.captionId }));
    expect(current.phase).toBe("voting");
    const revealed = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(revealed.error).toBeUndefined();
    expect(revealed.state.phase).toBe("matchup_reveal");
    expect(revealed.effects).toContainEqual({ type: "cue_sound", cue: "fanfare", audience: "all" });

    const view = viewOf(revealed.state, viewerOf(ADA));
    const reveal = view.matchupReveal!;
    expect(reveal.totalVotes).toBe(2);
    expect(reveal.cleanSweep).toBe(true);
    expect(reveal.winnerAuthorIds).toEqual(["ada"]);
    const adaEntry = reveal.entries.find((e) => e.authorId === "ada")!;
    expect(adaEntry).toMatchObject({
      voteCount: 2,
      votePercent: 100,
      votePoints: 200,
      knockoutBonus: BANTER_KNOCKOUT_BONUS,
      pointsAwarded: 450,
      isCleanSweep: true,
      isWinner: true,
    });
    expect(revealed.state.participantScores.ada).toBe(450);
    expect(revealed.state.knockoutTotal).toBe(1);
    expect(revealed.state.knockoutsByParticipant.ada).toBe(1);

    // A single vote (even 100%) is NOT a knockout.
    const players2 = [ADA, BEN, CY];
    const second = start(players2, { packIds: [SINGLE_PACK] });
    let state2 = openWriting(second.ctx, second.state);
    state2 = submitAllAssigned(second.ctx, state2, players2, (p) => `${p.nickname} caption`);
    const target = viewOf(state2, viewerOf(BEN)).voting!.captions.find((c) => c.text === "Ada caption")!;
    state2 = noError(act(second.ctx, state2, actorOf(BEN), { type: "vote_caption", captionId: target.captionId }));
    const reveal2 = act(second.ctx, state2, actorOf(MOD_GM), { type: "gm_next" }).state;
    const entry2 = viewOf(reveal2, viewerOf(ADA)).matchupReveal!.entries.find((e) => e.authorId === "ada")!;
    expect(entry2.voteCount).toBe(1);
    expect(entry2.isCleanSweep).toBe(false);
    expect(entry2.pointsAwarded).toBe(100);
  });

  it("handles blank captions: placeholder text, zero points, no votes", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada wrote this" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben wrote this" }));
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));

    // Cy's blank caption can't be selected; Ada votes for Ben and Ben votes for Ada.
    const adaVoting = viewOf(current, viewerOf(ADA)).voting!;
    const blank = adaVoting.captions.find((c) => c.isBlank)!;
    expect(blank.text).toBe(BANTER_BLANK_ANSWER_PLACEHOLDER);
    expect(blank.isOwn).toBe(false);

    current = noError(
      act(ctx, current, actorOf(ADA), {
        type: "vote_caption",
        captionId: adaVoting.captions.find((c) => c.text === "ben wrote this")!.captionId,
      }),
    );
    current = noError(
      act(ctx, current, actorOf(BEN), {
        type: "vote_caption",
        captionId: viewOf(current, viewerOf(BEN)).voting!.captions.find((c) => c.text === "ada wrote this")!
          .captionId,
      }),
    );
    current = noError(
      act(ctx, current, actorOf(CY), {
        type: "vote_caption",
        captionId: viewOf(current, viewerOf(CY)).voting!.captions.find((c) => c.text === "ada wrote this")!
          .captionId,
      }),
    );
    expect(current.phase).toBe("matchup_reveal");

    const reveal = viewOf(current, viewerOf(ADA)).matchupReveal!;
    const cyEntry = reveal.entries.find((e) => e.authorId === "cy")!;
    expect(cyEntry.isBlank).toBe(true);
    expect(cyEntry.text).toBe(BANTER_BLANK_ANSWER_PLACEHOLDER);
    expect(cyEntry.voteCount).toBe(0);
    expect(cyEntry.votePoints).toBe(0);
    expect(cyEntry.knockoutBonus).toBe(0);
    expect(cyEntry.pointsAwarded).toBe(0);
    expect(cyEntry.isWinner).toBe(false);
    expect(current.participantScores.cy ?? 0).toBe(0);
    expect(current.participantScores.ada).toBe(200);
    expect(current.participantScores.ben).toBe(100);
  });

  it("double-points finale: +200 per vote, flat +250 knockout, 2× multiplier surfaced in views", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], roundCount: 2 });

    // Round 1: Ada 200, Ben 100, Cy 0.
    let current = playRound(ctx, state, players, {
      textFor: (p) => `${p.nickname} caption`,
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(current.phase).toBe("round_scores");
    expect(current.roundIndex).toBe(0);
    expect(current.participantScores).toMatchObject({ ada: 200, ben: 100 });

    // Advance straight into the final round's writing phase (no extra intro click).
    current = nextRound(ctx, current);
    expect(current.phase).toBe("writing");
    expect(current.roundIndex).toBe(1);
    expect(current.roundType).toBe("final");
    expect(current.matchupMode).toBe("all_in");
    const finalRoundView = viewOf(current, viewerOf(ADA));
    expect(finalRoundView.roundMultiplier).toBe(2);
    expect(finalRoundView.roundType).toBe("final");

    // Final round: all 3 write; Ben & Cy vote for Ada, GM reveals before Ada votes.
    current = openWriting(ctx, current);
    expect(current.phase).toBe("writing");
    expect(current.matchups).toHaveLength(1);
    expect(current.matchups[0]?.prompt.roundType).toBe("final");
    current = submitAllAssigned(ctx, current, players, (p) => `${p.nickname} finale caption`);
    expect(current.phase).toBe("voting");

    const votingView = viewOf(current, viewerOf(BEN)).voting!;
    expect(votingView.multiplier).toBe(2);
    expect(votingView.perVotePoints).toBe(200);

    const adaFinalCaption = votingView.captions.find((c) => c.text === "Ada finale caption")!;
    current = noError(
      act(ctx, current, actorOf(BEN), { type: "vote_caption", captionId: adaFinalCaption.captionId }),
    );
    current = noError(
      act(ctx, current, actorOf(CY), {
        type: "vote_caption",
        captionId: viewOf(current, viewerOf(CY)).voting!.captions.find(
          (c) => c.text === "Ada finale caption",
        )!.captionId,
      }),
    );
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("matchup_reveal");

    const revealView = viewOf(current, viewerOf(ADA)).matchupReveal!;
    expect(revealView.multiplier).toBe(2);
    expect(revealView.perVotePoints).toBe(200);
    const adaFinal = revealView.entries.find((e) => e.authorId === "ada")!;
    // 2 votes × 200 = 400 (2×) plus the flat 250 knockout bonus (not doubled).
    expect(adaFinal.votePoints).toBe(400);
    expect(adaFinal.knockoutBonus).toBe(250);
    expect(adaFinal.pointsAwarded).toBe(650);
    expect(revealView.cleanSweep).toBe(true);
    expect(current.participantScores.ada).toBe(850);
    expect(current.participantScores.ben).toBe(100);
    expect(current.participantScores.cy ?? 0).toBe(0);

    current = nextRound(ctx, current); // → round_scores
    expect(current.phase).toBe("round_scores");
    const summary = viewOf(current, viewerOf(ADA)).roundSummary!;
    expect(summary.roundType).toBe("final");
    expect(summary.multiplier).toBe(2);
    expect(summary.roundTopIds).toEqual(["ada"]);
    expect(summary.roundTopPoints).toBe(650);
    expect(summary.standings.find((row) => row.participantId === "ada")).toMatchObject({
      score: 850,
      roundPoints: 650,
    });
  });
});

/* -------------------------------------------------------------------------- */
/* 8. Duel mode (5+ players) & sequential matchups                            */
/* -------------------------------------------------------------------------- */

describe("duel mode for 5+ players", () => {
  const FIVE = [ADA, BEN, CY, DEE, EVI];

  it("pairs five players into a 1v1 and a 3-way with zero idle writers", () => {
    const { ctx, state } = start(FIVE, { packIds: [SINGLE_PACK], roundCount: 2 });
    expect(state.matchupMode).toBe("duel");
    expect(state.phase).toBe("intro");

    const writing = openWriting(ctx, state);
    expect(writing.matchupMode).toBe("duel");
    expect(writing.matchups).toHaveLength(2);
    const sizes = writing.matchups.map((m) => m.authorIds.length).sort((a, b) => a - b);
    expect(sizes).toEqual([2, 3]);
    const allAuthors = writing.matchups.flatMap((m) => m.authorIds);
    expect(new Set(allAuthors)).toEqual(new Set(["ada", "ben", "cy", "dee", "evi"]));
    expect(allAuthors).toHaveLength(5);
    // Prompts are distinct within the round.
    expect(writing.matchups[0]?.prompt.id).not.toBe(writing.matchups[1]?.prompt.id);

    for (const player of FIVE) {
      const view = viewOf(writing, viewerOf(player));
      expect(view.myPrompts).toHaveLength(1);
      const promptIndex = view.myPrompts[0]!.matchupIndex;
      const otherIndex = promptIndex === 0 ? 1 : 0;
      const otherPrompt = writing.matchups[otherIndex]!.prompt.prompt;
      const json = JSON.stringify(view);
      expect(json).not.toContain(otherPrompt);
      expect(view.writingProgress).toMatchObject({
        assignedCount: 5,
        submittedCount: 0,
        connectedCount: 5,
        myAssigned: true,
      });
    }
  });

  it("authors watch their own duel; everyone else votes; matchups reveal one by one", () => {
    const { ctx, state } = start(FIVE, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, FIVE, (p) => `${p.nickname} duel caption`);
    expect(current.phase).toBe("voting");

    const first = current.matchups[0]!;
    const firstAuthors = first.authorIds;
    const firstVoters = FIVE.filter((p) => !firstAuthors.includes(p.id));
    expect(firstVoters).toHaveLength(3);
    expect(current.currentMatchupIndex).toBe(0);

    // Authors watch live; non-authors are eligible. No eligible/voted ids leak to non-moderators.
    for (const author of firstAuthors) {
      const player = FIVE.find((p) => p.id === author)!;
      const view = viewOf(current, viewerOf(player));
      expect(view.voting?.canVote).toBe(false);
      expect(view.voting?.isAuthor).toBe(true);
      expect(view.voting?.eligibleVoterCount).toBe(3);
      expect(view.voting?.eligibleVoterIds).toEqual([]);
      const target = view.voting!.captions[0]!;
      const denied = act(ctx, current, actorOf(player), { type: "vote_caption", captionId: target.captionId });
      expect(denied.error).toBeTruthy();
    }
    for (const voter of firstVoters) {
      const view = viewOf(current, viewerOf(voter));
      expect(view.voting?.canVote).toBe(true);
      expect(view.voting?.isAuthor).toBe(false);
      expect(view.voting?.eligibleVoterIds).toEqual([]);
      expect(view.voting?.votedParticipantIds).toEqual([]);
    }

    // All three voters sweep the same caption → 3 × 100 + 250 = 550.
    const firstAuthor = firstAuthors[0]!;
    const sweepAuthor = FIVE.find((p) => p.id === firstAuthor)!;
    const targetText = `${sweepAuthor.nickname} duel caption`;
    for (const voter of firstVoters) {
      if (current.phase !== "voting") break;
      const view = viewOf(current, viewerOf(voter));
      const pick = view.voting!.captions.find((c) => c.text === targetText)!;
      current = noError(act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }));
    }
    expect(current.phase).toBe("matchup_reveal");
    expect(current.currentMatchupIndex).toBe(0);
    const reveal = viewOf(current, viewerOf(ADA)).matchupReveal!;
    expect(reveal.cleanSweep).toBe(true);
    expect(reveal.totalVotes).toBe(3);
    expect(reveal.perVotePoints).toBe(100);
    expect(reveal.multiplier).toBe(1);
    expect(current.participantScores[sweepAuthor.id]).toBe(550);
    expect(current.knockoutTotal).toBe(1);

    // Next matchup opens for voting with the other players as voters.
    const next = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(next.error).toBeUndefined();
    current = next.state;
    expect(current.phase).toBe("voting");
    expect(current.currentMatchupIndex).toBe(1);
    const second = current.matchups[1]!;
    expect(second.authorIds).toHaveLength(3);
    const secondVoters = FIVE.filter((p) => !second.authorIds.includes(p.id));
    expect(secondVoters).toHaveLength(2);
    for (const voter of secondVoters) {
      const view = viewOf(current, viewerOf(voter));
      expect(view.voting?.canVote).toBe(true);
      expect(view.voting?.eligibleVoterCount).toBe(2);
    }
    for (const authorId of second.authorIds) {
      const author = FIVE.find((p) => p.id === authorId)!;
      expect(viewOf(current, viewerOf(author)).voting?.canVote).toBe(false);
    }

    // Both voters pick the same caption → 2 × 100 + 250 = 450.
    const secondWinnerId = second.authorIds[0]!;
    const secondWinner = FIVE.find((p) => p.id === secondWinnerId)!;
    const secondTargetText = `${secondWinner.nickname} duel caption`;
    for (const voter of secondVoters) {
      if (current.phase !== "voting") break;
      const view = viewOf(current, viewerOf(voter));
      const pick = view.voting!.captions.find((c) => c.text === secondTargetText)!;
      current = noError(act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }));
    }
    expect(current.phase).toBe("matchup_reveal");
    expect(current.currentMatchupIndex).toBe(1);
    const reveal2 = viewOf(current, viewerOf(ADA)).matchupReveal!;
    expect(reveal2.matchupIndex).toBe(1);
    expect(reveal2.cleanSweep).toBe(true);
    expect(current.participantScores[secondWinner.id]).toBe(450);
    expect(current.knockoutTotal).toBe(2);

    // After the last reveal, the GM moves to round_scores.
    current = nextRound(ctx, current);
    expect(current.phase).toBe("round_scores");
    const summary = viewOf(current, viewerOf(ADA)).roundSummary!;
    expect(summary.matchups).toHaveLength(2);
    expect(summary.matchups[0]?.matchupIndex).toBe(0);
    expect(summary.matchups[1]?.matchupIndex).toBe(1);
    expect(summary.standings).toHaveLength(5);
    expect(summary.standings[0]?.participantId).toBe(sweepAuthor.id);
    expect(summary.standings[0]?.score).toBe(550);
    expect(summary.roundTopIds).toEqual([sweepAuthor.id]);
    expect(summary.roundTopPoints).toBe(550);

    // The Finale is always a single All-In clash for all five, entered straight into writing.
    current = nextRound(ctx, current);
    expect(current.phase).toBe("writing");
    expect(current.roundType).toBe("final");
    expect(current.matchupMode).toBe("all_in");
    current = openWriting(ctx, current);
    expect(current.matchups).toHaveLength(1);
    expect(current.matchups[0]?.kind).toBe("all_in");
    expect(new Set(current.matchups[0]?.authorIds)).toEqual(new Set(FIVE.map((p) => p.id)));
    expect(current.matchups[0]?.prompt.roundType).toBe("final");
  });

  it("runs duels for exactly 4 players when matchupMode is explicitly 'duels'", () => {
    const four = [ADA, BEN, CY, DEE];
    const { ctx, state } = start(four, {
      packIds: [SINGLE_PACK],
      matchupMode: "duels",
      roundCount: 2,
    });
    expect(state.matchupMode).toBe("duel");
    const writing = openWriting(ctx, state);
    expect(writing.matchups).toHaveLength(2);
    expect(writing.matchups.map((m) => m.authorIds.length)).toEqual([2, 2]);

    let current = submitAllAssigned(ctx, writing, four, (p) => `${p.nickname} 1v1`);
    expect(current.phase).toBe("voting");
    const firstAuthors = current.matchups[0]!.authorIds;
    const voters = four.filter((p) => !firstAuthors.includes(p.id));
    expect(voters).toHaveLength(2);

    const winnerId = firstAuthors[0]!;
    const winner = four.find((p) => p.id === winnerId)!;
    for (const voter of voters) {
      const pick = viewOf(current, viewerOf(voter)).voting!.captions.find(
        (c) => c.text === `${winner.nickname} 1v1`,
      )!;
      current = noError(act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }));
    }
    expect(current.phase).toBe("matchup_reveal");
    expect(viewOf(current, viewerOf(ADA)).matchupReveal?.cleanSweep).toBe(true);
    expect(current.participantScores[winner.id]).toBe(450);
  });
});

/* -------------------------------------------------------------------------- */
/* 9. Strict secret projection invariants across phases                       */
/* -------------------------------------------------------------------------- */

describe("secret projection invariants", () => {
  const FIVE = [ADA, BEN, CY, DEE, EVI];

  it("never leaks prompts or captions during writing (players / playing GM / stage)", () => {
    const { ctx, state } = start([...FIVE, MOD_GM, PLAY_GM], {
      packIds: [SINGLE_PACK],
      roundCount: 2,
    });
    // With 6 competing players (FIVE + PLAY_GM) auto mode runs duels.
    const writing = openWriting(ctx, state);
    expect(writing.matchups.length).toBeGreaterThan(1);

    const allPrompts = writing.matchups.map((m) => m.prompt.prompt);
    const allCaptions = ["alpha caption", "bravo caption", "charlie caption", "delta caption", "echo caption"];

    // Partial progress with distinctive captions.
    let current = writing;
    const players = [...FIVE, PLAY_GM];
    for (let i = 0; i < 4; i += 1) {
      if (current.phase !== "writing") break;
      const player = players[i]!;
      const view = viewOf(current, viewerOf(player));
      if (view.myPrompts.length === 0) continue;
      current = noError(
        act(ctx, current, actorOf(player), { type: "submit_caption", text: allCaptions[i]! }),
      );
    }
    expect(current.phase).toBe("writing");

    for (const viewer of [
      ...players.map((p) => viewerOf(p)),
      viewerOf(MOD_GM),
      STAGE_VIEWER,
    ]) {
      const view = viewOf(current, viewer);
      expect(view.voting).toBeNull();
      expect(view.matchupReveal).toBeNull();
      if (viewer.kind === "participant" && !viewer.isGm) {
        // Players only see their own assigned prompt(s).
        const ownPrompts = new Set(view.myPrompts.map((p) => p.prompt.prompt));
        for (const prompt of allPrompts) {
          if (!ownPrompts.has(prompt)) {
            expect(JSON.stringify(view)).not.toContain(prompt);
          }
        }
        expect(view.moderatorMatchups).toBeNull();
        expect(view.moderatorVoting).toBeNull();
      } else if (viewer.kind === "stage") {
        expect(view.myPrompts).toEqual([]);
        for (const prompt of allPrompts) {
          expect(JSON.stringify(view)).not.toContain(prompt);
        }
        for (const caption of allCaptions) {
          expect(JSON.stringify(view)).not.toContain(caption);
        }
        expect(view.writingProgress?.submittedCount).toBe(4);
      } else if (viewer.kind === "participant" && viewer.isGm && viewer.gmMode === "playing") {
        // Playing GM is treated like a player, never a moderator.
        expect(view.moderatorMatchups).toBeNull();
        expect(view.moderatorVoting).toBeNull();
        for (const caption of allCaptions) {
          const own = view.myPrompts[0]?.caption ?? "";
          if (own !== caption) {
            expect(JSON.stringify(view)).not.toContain(caption);
          }
        }
      } else {
        // Moderating GM sees everything.
        expect(view.isModerating).toBe(true);
        expect(view.moderatorMatchups).toHaveLength(writing.matchups.length);
        const modJson = JSON.stringify(view.moderatorMatchups);
        for (const prompt of allPrompts) expect(modJson).toContain(prompt);
        for (const caption of allCaptions.slice(0, 4)) expect(modJson).toContain(caption);
      }
    }
  });

  it("never leaks authors, avatars, eligibility or who-voted during voting", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE, MOD_GM, PLAY_GM], {
      packIds: [SINGLE_PACK],
      roundCount: 2,
    });
    let current = openWriting(ctx, state);
    const players = [ADA, BEN, CY, DEE, PLAY_GM];
    current = submitAllAssigned(ctx, current, players, (p) => `punch-${p.id}-line`);
    expect(current.phase).toBe("voting");

    // One player votes; ensure the view still hides who voted for what.
    const firstVoter = viewOf(current, viewerOf(ADA));
    if (firstVoter.voting?.canVote) {
      const target = firstVoter.voting.captions.find((c) => !c.isOwn)!;
      current = noError(
        act(ctx, current, actorOf(ADA), { type: "vote_caption", captionId: target.captionId }),
      );
    }
    const votingState = current;
    const eligible = viewOf(votingState, viewerOf(ADA)).voting?.eligibleVoterCount ?? 0;
    expect(eligible).toBeGreaterThan(0);

    for (const viewer of [
      viewerOf(ADA),
      viewerOf(BEN),
      viewerOf(PLAY_GM),
      viewerOf(MOD_GM),
      STAGE_VIEWER,
    ]) {
      const view = viewOf(votingState, viewer);
      expect(view.voting).not.toBeNull();
      const votingJson = JSON.stringify(view.voting);
      expect(votingJson).not.toContain("authorId");
      expect(votingJson).not.toContain("authorName");
      expect(votingJson).not.toContain("avatarColor");
      expect(votingJson).not.toContain("avatarIcon");
      expect(votingJson).not.toContain("\"voters\"");
      // Caption ids are never participant ids.
      for (const caption of view.voting?.captions ?? []) {
        expect(["ada", "ben", "cy", "dee", "gm-play", "gm-mod"]).not.toContain(caption.captionId);
      }
      // The prompt of the current voting clash is public.
      expect(view.voting?.prompt.prompt.length).toBeGreaterThan(0);
      // No future/revealed data during voting.
      expect(view.matchupReveal).toBeNull();
      expect(view.roundSummary).toBeNull();
    }

    // Non-moderators get no eligible/voted ids and no participant ids either.
    for (const viewer of [viewerOf(ADA), viewerOf(BEN), viewerOf(PLAY_GM), STAGE_VIEWER]) {
      const view = viewOf(votingState, viewer);
      expect(view.voting?.eligibleVoterIds).toEqual([]);
      expect(view.voting?.votedParticipantIds).toEqual([]);
      expect(JSON.stringify(view.voting)).not.toMatch(/"ada"|"ben"|"cy"|"dee"|"gm-play"/);
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
    }

    // Moderating GM gets the full picture.
    const modView = viewOf(votingState, viewerOf(MOD_GM));
    expect(modView.moderatorVoting).not.toBeNull();
    expect(modView.moderatorMatchups).not.toBeNull();
    expect(modView.voting?.eligibleVoterIds.length).toBe(eligible);
    const allAuthorsInMatchups = modView.moderatorMatchups?.flatMap((m) =>
      m.authors.map((a) => a.participantId),
    );
    expect(allAuthorsInMatchups).toHaveLength(5);
  });

  it("reveals author names only after voting closes", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, [ADA, BEN, CY, DEE], (p) => `punch-${p.id}-line`);
    expect(current.phase).toBe("voting");

    // During voting: no author names in the stage view at all.
    const stageDuringVoting = JSON.stringify(viewOf(current, STAGE_VIEWER));
    expect(stageDuringVoting).not.toContain("Ada");
    expect(stageDuringVoting).not.toContain("Ben");
    expect(stageDuringVoting).not.toContain("Cy");
    expect(stageDuringVoting).not.toContain("Dee");
    expect(stageDuringVoting).not.toContain("authorName");

    // Reveal via the voting timer.
    const revealed = handleTimer(current, BANTER_VOTING_TIMER_ID).state;
    expect(revealed.phase).toBe("matchup_reveal");

    const stageReveal = viewOf(revealed, STAGE_VIEWER);
    expect(stageReveal.matchupReveal).not.toBeNull();
    expect(stageReveal.matchupReveal?.entries.map((e) => e.authorName).sort()).toEqual(
      ["Ada", "Ben", "Cy", "Dee"].sort(),
    );
    // Stage still has no personal/own flags.
    expect(stageReveal.matchupReveal?.entries.every((e) => e.isOwn === false)).toBe(true);
    expect(stageReveal.myPrompts).toEqual([]);

    // Players now see authors + their own flag.
    const benReveal = viewOf(revealed, viewerOf(BEN)).matchupReveal!;
    expect(benReveal.entries.find((e) => e.isOwn)?.authorName).toBe("Ben");
  });

  it("keeps myPrompts and moderator data out of round_scores and podium", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = playRound(ctx, state, [ADA, BEN, CY], {
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(current.phase).toBe("round_scores");

    for (const viewer of [viewerOf(ADA), viewerOf(BEN), STAGE_VIEWER]) {
      const view = viewOf(current, viewer);
      expect(view.roundSummary).not.toBeNull();
      expect(view.myPrompts).toEqual([]);
      expect(view.voting).toBeNull();
      expect(view.matchupReveal).toBeNull();
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
    }
    const modView = viewOf(current, viewerOf(MOD_GM));
    expect(modView.moderatorMatchups).not.toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* 10. Participant changes & edge cases                                       */
/* -------------------------------------------------------------------------- */

describe("participant changes & edge cases", () => {
  it("includes a joiner during intro in the next pairing and re-resolves the matchup mode", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { packIds: [SINGLE_PACK], roundCount: 2 });
    expect(state.matchupMode).toBe("all_in");
    expect(viewOf(state, viewerOf(ADA)).matchupMode).toBe("all_in");

    const joined = handleParticipantChange(ctx, state, { type: "joined", participant: EVI });
    expect(joined.error).toBeUndefined();
    expect(joined.state.roster.some((p) => p.id === "evi")).toBe(true);
    expect(joined.state.matchupMode).toBe("duel");
    expect(viewOf(joined.state, viewerOf(EVI)).isCompeting).toBe(true);

    const writing = openWriting(ctx, joined.state);
    expect(writing.matchups).toHaveLength(2);
    const authors = writing.matchups.flatMap((m) => m.authorIds);
    expect(new Set(authors)).toEqual(new Set(["ada", "ben", "cy", "dee", "evi"]));
  });

  it("handles a mid-round joiner: no prompt or vote this round, and they don't block auto-advance", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada caption" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben caption" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "submit_caption", text: "cy caption" }));
    expect(current.phase).toBe("voting");

    const joined = handleParticipantChange(ctx, current, { type: "joined", participant: DEE });
    current = joined.state;
    const deeView = viewOf(current, viewerOf(DEE));
    expect(deeView.isCompeting).toBe(true);
    expect(deeView.myPrompts).toEqual([]);
    expect(deeView.voting?.canVote).toBe(false);
    expect(deeView.voting?.isAuthor).toBe(false);
    expect(deeView.voting?.eligibleVoterCount).toBe(3);

    const target = deeView.voting!.captions.find((c) => !c.isBlank)!;
    expect(
      act(ctx, current, actorOf(DEE), { type: "vote_caption", captionId: target.captionId }).error,
    ).toBeTruthy();

    // The three writers voting closes the round without waiting on Dee.
    for (const voter of [ADA, BEN, CY]) {
      if (current.phase !== "voting") break;
      const voting = viewOf(current, viewerOf(voter)).voting!;
      const pick = voting.captions.find((c) => !c.isBlank && !c.isOwn)!;
      current = noError(
        act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }),
      );
    }
    expect(current.phase).toBe("matchup_reveal");
  });

  it("a joiner during writing is not eligible this round but can play next round", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    const joined = handleParticipantChange(ctx, current, { type: "joined", participant: DEE });
    current = joined.state;
    const deeView = viewOf(current, viewerOf(DEE));
    expect(deeView.isCompeting).toBe(true);
    expect(deeView.myPrompts).toEqual([]);
    expect(deeView.writingProgress).toMatchObject({ myAssigned: false, mySubmitted: false });
    expect(act(ctx, current, actorOf(DEE), { type: "submit_caption", text: "too late" }).error).toBeTruthy();

    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada caption" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben caption" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "submit_caption", text: "cy caption" }));
    expect(current.phase).toBe("voting");
    expect(viewOf(current, viewerOf(DEE)).voting?.canVote).toBe(false);

    for (const voter of [ADA, BEN, CY]) {
      if (current.phase !== "voting") break;
      const voting = viewOf(current, viewerOf(voter)).voting!;
      const pick = voting.captions.find((c) => !c.isBlank && !c.isOwn)!;
      current = noError(
        act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }),
      );
    }
    expect(current.phase).toBe("matchup_reveal");
    current = nextRound(ctx, current); // round_scores
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current); // round 2 writing
    expect(current.phase).toBe("writing");
    expect(viewOf(current, viewerOf(DEE)).myPrompts).toHaveLength(1);
  });

  it("auto-closes writing when the last pending writer disconnects", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK], voteSeconds: 15 });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada caption" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben caption" }));
    expect(current.phase).toBe("writing");

    const disconnected = handleParticipantChange(ctx, current, {
      type: "disconnected",
      participantId: "cy",
    });
    expect(disconnected.error).toBeUndefined();
    expect(disconnected.state.phase).toBe("voting");
    expect(disconnected.effects).toContainEqual({
      type: "schedule_timer",
      timerId: BANTER_VOTING_TIMER_ID,
      durationMs: 15_000,
      label: "Voting timer",
    });
    // Cy's view is no longer eligible; Ada/Ben still vote.
    expect(viewOf(disconnected.state, viewerOf(ADA)).voting?.eligibleVoterCount).toBe(2);
  });

  it("holds a host pause when the last pending writer or voter disconnects", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK], voteSeconds: 15 });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada caption" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben caption" }));
    const paused = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    const disconnected = handleParticipantChange(ctx, paused, {
      type: "disconnected",
      participantId: "cy",
    });
    expect(disconnected.state.phase).toBe("writing");
    expect(disconnected.state.paused).toBe(true);

    const resumed = noError(act(ctx, disconnected.state, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    // Resuming re-evaluates auto-advance: Ada + Ben already wrote, Cy is gone -> voting opens immediately.
    expect(resumed.phase).toBe("voting");
    const voting = resumed;
    const adaVoting = viewOf(voting, viewerOf(ADA)).voting!;
    const pick = adaVoting.captions.find((caption) => !caption.isOwn)!;
    const voted = noError(
      act(ctx, voting, actorOf(ADA), { type: "vote_caption", captionId: pick.captionId }),
    );
    expect(voted.phase).toBe("voting");
    const pausedVote = noError(act(ctx, voted, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    const voterGone = handleParticipantChange(ctx, pausedVote, {
      type: "disconnected",
      participantId: "ben",
    });
    expect(voterGone.state.phase).toBe("voting");
    expect(voterGone.state.paused).toBe(true);
  });

  it("auto-reveals when a pending voter disconnects after everyone else voted", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, [ADA, BEN, CY, DEE], (p) => `${p.nickname} caption`);
    expect(current.phase).toBe("voting");

    for (const voter of [ADA, BEN, CY]) {
      const voting = viewOf(current, viewerOf(voter)).voting!;
      const pick = voting.captions.find((c) => !c.isOwn)!;
      current = noError(act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }));
    }
    expect(current.phase).toBe("voting");

    const disconnected = handleParticipantChange(ctx, current, {
      type: "disconnected",
      participantId: "dee",
    });
    expect(disconnected.state.phase).toBe("matchup_reveal");
    expect(disconnected.state.matchups[0]?.reveal?.totalVotes).toBe(3);
  });

  it("reconnecting players rejoin voting eligibility", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben" }));
    // Cy disconnects → writing closes immediately.
    const dropped = handleParticipantChange(ctx, current, { type: "disconnected", participantId: "cy" });
    expect(dropped.state.phase).toBe("voting");
    // Cy reconnects and can vote again.
    const back = handleParticipantChange(ctx, dropped.state, {
      type: "reconnected",
      participantId: "cy",
    });
    expect(viewOf(back.state, viewerOf(CY)).voting?.canVote).toBe(true);
  });

  it("removes a leaver's caption and votes mid-match", () => {
    const { ctx, state } = start([ADA, BEN, CY, DEE], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, [ADA, BEN, CY, DEE], (p) => `${p.nickname} caption`);
    expect(current.phase).toBe("voting");
    expect(current.matchups[0]?.captionSlots).toHaveLength(4);

    // Ada votes for Ben's caption; then Dee leaves.
    const adaVoting = viewOf(current, viewerOf(ADA)).voting!;
    const benCaption = adaVoting.captions.find((c) => c.text === "Ben caption")!;
    current = noError(act(ctx, current, actorOf(ADA), { type: "vote_caption", captionId: benCaption.captionId }));

    const left = handleParticipantChange(ctx, current, { type: "left", participantId: "dee" });
    expect(left.error).toBeUndefined();
    expect(left.state.roster.some((p) => p.id === "dee")).toBe(false);
    expect(left.state.matchups[0]?.authorIds).not.toContain("dee");
    expect(left.state.matchups[0]?.captionSlots).toHaveLength(3);
    const benView = viewOf(left.state, viewerOf(BEN));
    expect(benView.voting?.captions.map((c) => c.text)).not.toContain("Dee caption");
    expect(benView.voting?.eligibleVoterCount).toBe(3);
    // Ada's vote for Ben survived Dee's departure.
    expect(left.state.matchups[0]?.votes.ada).toBe(benCaption.captionId);

    // A leaver who had voted: their vote and caption are cleaned up.
    const { ctx: ctx2, state: state2 } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    let s2 = openWriting(ctx2, state2);
    s2 = submitAllAssigned(ctx2, s2, [ADA, BEN, CY], (p) => `${p.nickname} caption`);
    const adaV2 = viewOf(s2, viewerOf(ADA)).voting!;
    s2 = noError(act(ctx2, s2, actorOf(ADA), {
      type: "vote_caption",
      captionId: adaV2.captions.find((c) => c.text === "Ben caption")!.captionId,
    }));
    const left2 = handleParticipantChange(ctx2, s2, { type: "left", participantId: "ada" });
    expect(left2.state.matchups[0]?.authorIds).not.toContain("ada");
    expect(left2.state.matchups[0]?.votes.ada).toBeUndefined();
    expect(left2.state.phase).toBe("voting");
    expect(viewOf(left2.state, viewerOf(BEN)).voting?.canVote).toBe(true);
    expect(viewOf(left2.state, viewerOf(CY)).voting?.canVote).toBe(true);
    expect(viewOf(left2.state, viewerOf(BEN)).voting?.eligibleVoterCount).toBe(2);
  });

  it("handles GM mode toggles: competing → moderating strips the player from the clash", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = noError(act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "ada caption" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "ben caption" }));

    const toggled = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    });
    expect(toggled.error).toBeUndefined();
    const cyView = viewOf(toggled.state, viewerOf({ ...CY, isGm: true, gmMode: "moderating" }));
    expect(cyView.isCompeting).toBe(false);
    expect(cyView.isModerating).toBe(true);
    expect(cyView.myPrompts).toEqual([]);
    expect(cyView.moderatorMatchups).not.toBeNull();
    expect(toggled.state.matchups[0]?.authorIds).toEqual(["ada", "ben"]);
    // Cy's slot is gone, so the two remaining writers trigger voting automatically.
    expect(toggled.state.phase).toBe("voting");
    expect(toggled.state.matchups[0]?.captionSlots).toHaveLength(2);
    expect(
      act(
        ctx,
        toggled.state,
        actorOf({ ...CY, isGm: true, gmMode: "moderating" }),
        { type: "vote_caption", captionId: "x" },
      ).error,
    ).toBeTruthy();
  });

  it("handles GM mode toggles: moderating → playing adds them as a competitor", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], { packIds: [SINGLE_PACK] });
    expect(state.matchupMode).toBe("all_in");

    const toggled = handleParticipantChange(ctx, state, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: false,
      gmMode: "playing",
    });
    const modAsPlayer: GameParticipant = { ...MOD_GM, isGm: false, gmMode: "playing" };
    const view = viewOf(toggled.state, viewerOf(modAsPlayer));
    expect(view.isCompeting).toBe(true);
    expect(view.isModerating).toBe(false);
    expect(view.canActAsGm).toBe(false);
    expect(toggled.state.matchupMode).toBe("all_in");

    const writing = openWriting(ctx, toggled.state);
    const modView = viewOf(writing, viewerOf(modAsPlayer));
    expect(modView.myPrompts).toHaveLength(1);
    expect(modView.isModerating).toBe(false);
    expect(writing.matchups[0]?.authorIds).toContain("gm-mod");
  });

  it("updates profile details via profile_updated", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, [ADA, BEN, CY], (p) => `${p.nickname} caption`);
    const updated = handleParticipantChange(ctx, current, {
      type: "profile_updated",
      participant: { ...ADA, nickname: "Adaeze", avatarColor: "plum", avatarIcon: "op_blitz" },
    });
    expect(viewOf(updated.state, viewerOf(CY)).isCompeting).toBe(true);
    const voting = handleTimer(updated.state, BANTER_VOTING_TIMER_ID).state;
    const reveal = viewOf(voting, viewerOf(BEN)).matchupReveal!;
    const adaEntry = reveal.entries.find((entry) => entry.authorId === "ada")!;
    expect(adaEntry.authorName).toBe("Adaeze");
    expect(adaEntry.avatarColor).toBe("plum");
    expect(adaEntry.avatarIcon).toBe("op_blitz");
  });

  it("ignores events for unknown participants and safely handles missing packs", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: ["does-not-exist"] });
    expect(state.decks.length).toBeGreaterThan(0);
    const unknown = handleParticipantChange(ctx, state, {
      type: "disconnected",
      participantId: "ghost",
    });
    expect(unknown.error).toBeUndefined();
    const left = handleParticipantChange(ctx, state, { type: "left", participantId: "ghost" });
    expect(left.state.roster).toHaveLength(3);
  });
});

/* -------------------------------------------------------------------------- */
/* 11. Custom packs & fallbacks                                               */
/* -------------------------------------------------------------------------- */

describe("custom packs & prompt pool fallbacks", () => {
  it("loads custom packs, validates items, dedupes prompts, and uses custom prompts", () => {
    const custom = customPack("custom-test", [
      { prompt: "Custom prompt one ______", roundType: "standard" },
      { prompt: "Custom prompt two ______", roundType: "standard" },
      { prompt: "Custom finale prompt ______", roundType: "final" },
    ]);
    const withJunk = {
      ...custom,
      items: [
        ...custom.items,
        { id: "bad-id", prompt: "" } as unknown as BanterPrompt,
        { id: "custom-test-1", prompt: "Custom prompt one ______", category: "dup", roundType: "standard" as const },
      ],
      itemCount: 5,
    };

    const { ctx, state } = start([ADA, BEN, CY], {
      packIds: ["custom-test"],
      roundCount: 2,
    }, { packs: [withJunk] });

    expect(state.packTitles).toEqual(["Pack custom-test"]);
    const standardDeck = state.decks.find((deck) => deck.roundType === "standard");
    expect(standardDeck?.deck.map((p) => p.prompt).sort()).toEqual([
      "Custom prompt one ______",
      "Custom prompt two ______",
    ]);
    expect(standardDeck?.packId).toBe("custom-test");

    const writing = openWriting(ctx, state);
    expect(["Custom prompt one ______", "Custom prompt two ______"]).toContain(
      writing.matchups[0]?.prompt.prompt,
    );
  });

  it("falls back to built-in prompts when the selected packs lack a round type", () => {
    const standardOnly = customPack("standard-only", [
      { prompt: "Only standard prompt A ______", roundType: "standard" },
    ]);
    const { ctx, state } = start([ADA, BEN, CY], {
      packIds: ["standard-only"],
      roundCount: 2,
    }, { packs: [standardOnly] });

    const writing = openWriting(ctx, state);
    expect(writing.matchups[0]?.prompt.prompt).toBe("Only standard prompt A ______");

    // Force through to the finale: the final prompt must come from the built-in pack.
    let current = noError(act(ctx, writing, actorOf(ADA), { type: "submit_caption", text: "a" }));
    current = noError(act(ctx, current, actorOf(BEN), { type: "submit_caption", text: "b" }));
    current = noError(act(ctx, current, actorOf(CY), { type: "submit_caption", text: "c" }));
    current = runVoting(ctx, current, [ADA, BEN, CY], (voting) =>
      voting.captions.find((c) => !c.isBlank && !c.isOwn),
    );
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current);
    expect(current.roundType).toBe("final");
    current = openWriting(ctx, current);
    const finalPrompt = current.matchups[0]?.prompt;
    expect(finalPrompt?.roundType).toBe("final");
    expect(finalPrompt?.packId).toBe("builtin-banter-final");
  });

  it("ignores packs for other games and cycles a single-prompt deck without getting stuck", () => {
    const wrongGame = customPack("wrong-game", [{ prompt: "Not banter" }], { gameId: "debate" });
    const tiny = customPack("tiny", [{ prompt: "Tiny standard ______", roundType: "standard" }]);
    const { ctx, state } = start([ADA, BEN, CY], {
      packIds: ["wrong-game", "tiny"],
      roundCount: 2,
    }, {
      packs: [wrongGame, tiny],
    });
    expect(state.packTitles).toEqual(["Pack tiny", "Grand Finale Showdowns"]);
    const writing = openWriting(ctx, state);
    expect(writing.matchups[0]?.prompt.prompt).toBe("Tiny standard ______");
    // The single prompt moved out of the deck into the discard pile after being drawn.
    const standardDeck = writing.decks.find((deck) => deck.roundType === "standard")!;
    expect(standardDeck.deck).toHaveLength(0);
    expect(standardDeck.discard.map((prompt) => prompt.prompt)).toEqual(["Tiny standard ______"]);
    // Completing the round still works and the Finale pulls from the built-in finale pack.
    let current = submitAllAssigned(ctx, writing, [ADA, BEN, CY], (p) => `${p.nickname} tiny caption`);
    expect(current.phase).toBe("voting");
    current = runVoting(ctx, current, [ADA, BEN, CY], (voting) =>
      voting.captions.find((c) => !c.isOwn && !c.isBlank),
    );
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current);
    expect(current.roundType).toBe("final");
  });

  it("falls back to the curated built-in packs when the provider has nothing", () => {
    const emptyProvider: ContentPackProvider = {
      getPack: () => null,
      listPacks: () => [],
    };
    const ctx: GameContext = {
      roomId: "room-empty",
      roomCode: "EMPT",
      now: 1_700_000_000_000,
      random: seededRandom(7),
      participants: [ADA, BEN, CY],
      packs: emptyProvider,
    };
    const result = createInitialState(ctx, DEFAULT_BANTER_CONFIG);
    expect(result.error).toBeUndefined();
    expect(result.state.decks.length).toBeGreaterThan(0);
    const writing = openWriting(ctx, result.state);
    expect(writing.matchups[0]?.prompt.prompt.length).toBeGreaterThan(10);
  });
});

/* -------------------------------------------------------------------------- */
/* 12. Full game flow, podium & final result                                  */
/* -------------------------------------------------------------------------- */

describe("full game flow, podium & final result", () => {
  it("runs a 2-round game to the podium with double-points finale and a single commit", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], roundCount: 2 });

    // Round 1 (standard): Ada 200, Ben 100, Cy 0.
    let current = playRound(ctx, state, players, {
      textFor: (player) => `${player.nickname} caption`,
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(current.phase).toBe("round_scores");

    const midLeaderboard = getLeaderboard(current);
    expect(midLeaderboard.entries[0]).toMatchObject({ id: "ada", score: 200, badge: "Leading" });

    // → Final round writing (Round 2+ skips the intro)
    current = nextRound(ctx, current);
    expect(current.phase).toBe("writing");
    expect(current.roundIndex).toBe(1);
    expect(current.roundType).toBe("final");
    expect(current.matchupMode).toBe("all_in");

    // Round 2 (final, 2×): Ada votes Cy; Ben & Cy vote Ada → Ada 400, Cy 200, Ben 0.
    current = playRound(ctx, current, players, {
      textFor: (player) => `${player.nickname} finale caption`,
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Cy finale caption");
        return voting.captions.find((c) => c.text === "Ada finale caption");
      },
    });
    expect(current.phase).toBe("round_scores");
    expect(current.participantScores).toMatchObject({ ada: 600, ben: 100, cy: 200 });
    const finalSummary = viewOf(current, viewerOf(ADA)).roundSummary!;
    expect(finalSummary.roundType).toBe("final");
    expect(finalSummary.multiplier).toBe(2);
    expect(finalSummary.matchups[0]?.perVotePoints).toBe(200);

    // The round_scores leaderboard shows deltas from the final round.
    const prePodiumLeaderboard = getLeaderboard(current);
    expect(prePodiumLeaderboard.entries.map((e) => e.id)).toEqual(["ada", "cy", "ben"]);
    expect(prePodiumLeaderboard.entries[0]).toMatchObject({
      id: "ada",
      score: 600,
      delta: 400,
      rank: 1,
      badge: "Leading",
    });
    expect(prePodiumLeaderboard.entries[1]).toMatchObject({ id: "cy", score: 200, delta: 200, rank: 2 });
    expect(prePodiumLeaderboard.entries[2]).toMatchObject({ id: "ben", score: 100, delta: 0, rank: 3 });

    // Crown the champion.
    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(podiumResult.error).toBeUndefined();
    expect(podiumResult.state.phase).toBe("final_podium");
    expect(isFinished(podiumResult.state)).toBe(true);
    expect(podiumResult.effects).toContainEqual({ type: "clear_all_timers" });
    expect(podiumResult.effects).toContainEqual({ type: "cue_sound", cue: "fanfare", audience: "all" });

    const commit = podiumResult.effects?.find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.gameId).toBe("banter");
      expect(commit.result.standings).toEqual([
        { participantId: "ada", rawScore: 600, rank: 1 },
        { participantId: "cy", rawScore: 200, rank: 2 },
        { participantId: "ben", rawScore: 100, rank: 3 },
      ]);
      expect(commit.result.summary).toContain("Ada");
      expect(commit.result.summary).toContain("600");
      expect(commit.result.highlights?.map((h) => h.label)).toEqual([
        "Banter Champion",
        "Banter Knockouts",
        "Most Voted Punchline",
        "Clashes Played",
      ]);
    }

    const podiumView = viewOf(podiumResult.state, STAGE_VIEWER);
    expect(podiumView.phase).toBe("final_podium");
    expect(podiumView.podium).not.toBeNull();
    expect(podiumView.podium?.winnerLabel).toBe("Ada");
    expect(podiumView.podium?.winnerNames).toEqual(["Ada"]);
    expect(podiumView.podium?.highlights).toHaveLength(4);
    expect(podiumView.podium?.highlights[0]).toEqual({
      label: "Banter Champion",
      value: "Ada · 600 pts",
    });
    expect(podiumView.podium?.highlights[1]?.label).toBe("Banter Knockouts");
    expect(podiumView.podium?.highlights[3]).toEqual({ label: "Clashes Played", value: "2" });
    expect(podiumView.podium?.standings.map((row) => row.participantId)).toEqual(["ada", "cy", "ben"]);
    expect(podiumView.voting).toBeNull();
    expect(podiumView.matchupReveal).toBeNull();
    expect(podiumView.roundSummary).toBeNull();
    expect(podiumView.myPrompts).toEqual([]);
    expect(podiumView.paused).toBe(false);

    // Player-facing podium marks "isMe" only for the viewer.
    const benPodium = viewOf(podiumResult.state, viewerOf(BEN)).podium!;
    expect(benPodium.standings.find((row) => row.isMe)?.participantId).toBe("ben");

    // No double commits, and no further advancement.
    const repeat = act(ctx, podiumResult.state, actorOf(MOD_GM), { type: "gm_next" });
    expect(repeat.error).toBeTruthy();
    expect(repeat.effects).toBeUndefined();
    expect(handleTimer(podiumResult.state, BANTER_WRITING_TIMER_ID).state).toBe(podiumResult.state);
    expect(handleTimer(podiumResult.state, BANTER_VOTING_TIMER_ID).state).toBe(podiumResult.state);

    // Final leaderboard keeps the totals.
    const finalLeaderboard = getLeaderboard(podiumResult.state);
    expect(finalLeaderboard.entries.map((e) => e.score)).toEqual([600, 200, 100]);
  });

  it("supports a 4-round game (3 standard + finale) with 4 players", () => {
    const players = [ADA, BEN, CY, DEE];
    const { ctx, state } = start(players, {
      packIds: [SINGLE_PACK],
      roundCount: 4,
      writeSeconds: 35,
      voteSeconds: 15,
    });
    expect(state.totalRounds).toBe(4);

    let current = state;
    for (let round = 0; round < 4; round += 1) {
      expect(current.phase).toBe(round === 0 ? "intro" : "writing");
      expect(current.roundIndex).toBe(round);
      expect(current.roundType).toBe(round === 3 ? "final" : "standard");
      expect(current.matchupMode).toBe("all_in");
      current = playRound(ctx, current, players, {
        textFor: (player) => `${player.nickname} r${round + 1}`,
        chooser: (voting) => {
          // Rotate the favourite so scores stay varied.
          const options = voting.captions.filter((c) => !c.isBlank && !c.isOwn);
          const winnerIndex = (round + 1) % players.length;
          const winner = players[winnerIndex]!;
          return (
            options.find((c) => c.text === `${winner.nickname} r${round + 1}`) ?? options[0]
          );
        },
      });
      expect(current.phase).toBe("round_scores");
      const summary = viewOf(current, viewerOf(ADA)).roundSummary!;
      expect(summary.roundNumber).toBe(round + 1);
      expect(summary.matchups).toHaveLength(1);
      if (round < 3) {
        current = nextRound(ctx, current);
      }
    }

    const finished = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(finished.error).toBeUndefined();
    expect(finished.state.phase).toBe("final_podium");
    const commit = finished.effects?.find((effect) => effect.type === "commit_result");
    expect(commit).toBeDefined();
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings).toHaveLength(4);
      expect(commit.result.highlights?.find((h) => h.label === "Clashes Played")?.value).toBe("4");
    }
    expect(getLeaderboard(finished.state).entries[0]?.score).toBeGreaterThan(
      getLeaderboard(finished.state).entries[1]?.score ?? 0,
    );
  });

  it("handles ties at the top of the podium", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, {
      packIds: [SINGLE_PACK],
      roundCount: 2,
      matchupMode: "all_in",
    });
    let current = state;
    // Round 1: nobody submits or votes → the all-blank All-In auto-finalizes.
    current = openWriting(ctx, current);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("matchup_reveal");
    current = nextRound(ctx, current);
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current);
    expect(current.roundType).toBe("final");

    // Round 2: Ada and Ben tie at 200 each (Cy votes Ada, Ben votes Cy? no — design 1 vote each).
    current = openWriting(ctx, current);
    current = submitAllAssigned(ctx, current, players, (p) => `${p.nickname} final`);
    // Ben votes Ada, Cy votes Ben, Ada votes Cy → each gets exactly 1 vote = 200 in finale.
    const targets: Array<[GameParticipant, string]> = [
      [BEN, "Ada final"],
      [CY, "Ben final"],
      [ADA, "Cy final"],
    ];
    for (const [voter, text] of targets) {
      const voting = viewOf(current, viewerOf(voter)).voting!;
      const pick = voting.captions.find((c) => c.text === text)!;
      current = noError(act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }));
    }
    expect(current.phase).toBe("matchup_reveal");
    expect(current.participantScores).toMatchObject({ ada: 200, ben: 200, cy: 200 });

    current = nextRound(ctx, current); // round_scores
    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(podiumResult.error).toBeUndefined();
    const view = viewOf(podiumResult.state, viewerOf(ADA));
    expect(view.podium?.winnerNames).toEqual(["Ada", "Ben", "Cy"]);
    expect(view.podium?.winnerLabel).toBe("Ada & Ben & Cy tie");
    expect(view.podium?.summary).toContain("tied");
    const commit = podiumResult.effects?.find((effect) => effect.type === "commit_result");
    if (commit && commit.type === "commit_result") {
      expect(commit.result.standings.map((s) => s.rank)).toEqual([1, 1, 1]);
    }
    expect(getLeaderboard(podiumResult.state).entries.every((e) => e.rank === 1)).toBe(true);
  });

  it("handles a game with no competing players without crashing", () => {
    // Solo moderating GM (zero competitors) skips the dead writing timer straight to podium.
    const solo = start([MOD_GM], { packIds: [SINGLE_PACK], roundCount: 2 });
    const started = act(solo.ctx, solo.state, actorOf(MOD_GM), { type: "gm_next" });
    const finished = noError(started);
    expect(finished.phase).toBe("final_podium");
    expect(finished.matchups).toHaveLength(0);
    expect(
      (started.effects ?? []).some(
        (effect) =>
          effect.type === "schedule_timer" && effect.timerId === BANTER_WRITING_TIMER_ID,
      ),
    ).toBe(false);
    expect((started.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(true);
    const view = viewOf(finished, viewerOf(MOD_GM));
    expect(view.podium?.winnerLabel).toBe("No winner");
    expect(view.podium?.standings).toEqual([]);

    // Zero competitors between rounds also jumps straight to podium, not a dead writing phase.
    const trio = start([ADA, BEN, CY], { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(trio.ctx, trio.state);
    current = submitAllAssigned(trio.ctx, current, [ADA, BEN, CY]);
    expect(current.phase).toBe("voting");
    current = nextRound(trio.ctx, current); // -> matchup_reveal
    current = nextRound(trio.ctx, current); // -> round_scores
    expect(current.phase).toBe("round_scores");
    for (const player of [ADA, BEN, CY]) {
      current = handleParticipantChange(trio.ctx, current, {
        type: "left",
        participantId: player.id,
      }).state;
    }
    const advance = act(trio.ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(advance.error).toBeUndefined();
    expect(advance.state.phase).toBe("final_podium");
    expect(
      (advance.effects ?? []).some(
        (effect) =>
          effect.type === "schedule_timer" && effect.timerId === BANTER_WRITING_TIMER_ID,
      ),
    ).toBe(false);

    // Single competitor via playing GM still plays cleanly.
    const one = start([MOD_GM, PLAY_GM], { packIds: [SINGLE_PACK], roundCount: 2 });
    const writing = openWriting(one.ctx, one.state);
    expect(writing.matchups).toHaveLength(1);
    expect(writing.matchups[0]?.authorIds).toEqual(["gm-play"]);
  });

  it("skips a duel voided by kicking both duelists mid-voting (no empty reveal)", () => {
    const SIX = [ADA, BEN, CY, DEE, EVI, OBI];
    const { ctx, state } = start(SIX, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, SIX, (p) => `${p.nickname} duel`);
    expect(current.phase).toBe("voting");
    expect(current.currentMatchupIndex).toBe(0);

    const voided = current.matchups[0]!;
    expect(voided.authorIds).toHaveLength(2);
    expect(current.matchupsPlayed).toBe(0);

    const [firstAuthorId, secondAuthorId] = voided.authorIds;
    current = handleParticipantChange(ctx, current, {
      type: "left",
      participantId: firstAuthorId!,
    }).state;
    expect(current.currentMatchupIndex).toBe(0);
    const secondKick = handleParticipantChange(ctx, current, {
      type: "left",
      participantId: secondAuthorId!,
    });
    expect(secondKick.error).toBeUndefined();
    current = secondKick.state;

    // Voided clash is skipped, not revealed with an empty board.
    expect(current.matchups[0]?.reveal).toBeNull();
    expect(current.phase).toBe("voting");
    expect(current.currentMatchupIndex).toBe(1);
    expect(current.matchupsPlayed).toBe(0);
    expect(
      (secondKick.effects ?? []).some((effect) => effect.type === "toast"),
    ).toBe(true);
    expect(viewOf(current, viewerOf(CY)).voting?.eligibleVoterCount).toBe(2);
  });

  it("summarizes a zero-vote round with roundTopPoints 0 and empty roundTopIds", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, {
      packIds: [SINGLE_PACK],
      roundCount: 2,
      matchupMode: "all_in",
    });
    let current = openWriting(ctx, state);
    current = submitAllAssigned(ctx, current, players);
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" })); // close voting, 0 votes
    current = nextRound(ctx, current); // -> round_scores
    expect(current.phase).toBe("round_scores");
    const summary = viewOf(current, viewerOf(ADA)).roundSummary!;
    expect(summary.roundTopPoints).toBe(0);
    expect(summary.roundTopIds).toEqual([]);
    expect(summary.standings.every((row) => row.roundPoints === 0)).toBe(true);
  });

  it("exposes server module helpers through the module interface", () => {
    const { ctx, state } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    const viaModule = banterServerModule.createInitialState(ctx, DEFAULT_BANTER_CONFIG);
    expect(viaModule.error).toBeUndefined();
    expect(viaModule.state.phase).toBe("intro");
    expect(viaModule.state.totalRounds).toBe(3);

    const started = banterServerModule.handleAction(ctx, state, actorOf(MOD_GM), { type: "gm_next" });
    expect(started.error).toBeUndefined();
    expect(started.state.phase).toBe("writing");
    const projected = banterServerModule.projectState(started.state, viewerOf(ADA));
    expect(projected.phase).toBe("writing");
    expect(projected.myPrompts).toHaveLength(1);
    expect(banterServerModule.isFinished(state)).toBe(false);
    expect(banterServerModule.getLeaderboard(started.state)?.unit).toBe("pts");
    expect(banterServerModule.actionSchema.safeParse({ type: "gm_next" }).success).toBe(true);
    expect(banterServerModule.configSchema.safeParse(DEFAULT_BANTER_CONFIG).success).toBe(true);
    expect(banterServerModule.manifest).toBe(BANTER_MANIFEST);
  });
});

/* -------------------------------------------------------------------------- */
/* Round 2 live regressions                                                   */
/* -------------------------------------------------------------------------- */

describe("Banter Battle Round 2 voting regressions", () => {
  const FIVE = [ADA, BEN, CY, DEE, EVI];

  it("auto-advances an All-In clash with one submitted caption (lone author cannot vote)", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    current = noError(
      act(ctx, current, actorOf(ADA), { type: "submit_caption", text: "only ada wrote" }),
    );
    // Ben & Cy time out blank, so Ada's is the only caption on the board.
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("voting");

    const adaView = viewOf(current, viewerOf(ADA));
    const adaVoting = adaView.voting!;
    expect(adaVoting.isAuthor).toBe(true);
    expect(adaVoting.canVote).toBe(false);
    expect(adaVoting.eligibleVoterCount).toBe(2);
    expect(banterVotingNotice(adaView, adaVoting)).toBe("author_waiting");
    // The lone author is no longer an eligible voter.
    const loneCaption = adaVoting.captions.find((c) => c.text === "only ada wrote")!;
    expect(
      act(ctx, current, actorOf(ADA), { type: "vote_caption", captionId: loneCaption.captionId })
        .error,
    ).toBeTruthy();

    // Ben & Cy both have exactly one legal caption to pick.
    const benVoting = viewOf(current, viewerOf(BEN)).voting!;
    expect(benVoting.canVote).toBe(true);
    expect(benVoting.eligibleVoterCount).toBe(2);

    const afterBen = noError(
      act(ctx, current, actorOf(BEN), { type: "vote_caption", captionId: loneCaption.captionId }),
    );
    expect(afterBen.phase).toBe("voting");
    // The last remaining voter closes the clash immediately — no timer wait.
    const lastVote = act(ctx, afterBen, actorOf(CY), {
      type: "vote_caption",
      captionId: loneCaption.captionId,
    });
    expect(lastVote.error).toBeUndefined();
    expect(lastVote.state.phase).toBe("matchup_reveal");

    const reveal = viewOf(lastVote.state, viewerOf(ADA)).matchupReveal!;
    expect(reveal.totalVotes).toBe(2);
    expect(reveal.cleanSweep).toBe(false);
    const adaEntry = reveal.entries.find((entry) => entry.authorId === "ada")!;
    expect(adaEntry).toMatchObject({
      voteCount: 2,
      votePercent: 100,
      votePoints: 200,
      knockoutBonus: 0,
      pointsAwarded: 200,
      isWinner: true,
      isCleanSweep: false,
    });
    expect(lastVote.state.knockoutTotal).toBe(0);
    expect(lastVote.state.participantScores.ada).toBe(200);
  });

  it("never awards the +250 knockout bonus against a blank or timed-out opponent", () => {
    const { ctx, state } = start(FIVE, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    const duel = current.matchups[0]!;
    expect(duel.kind).toBe("duel");
    expect(duel.authorIds).toHaveLength(2);
    const [soloAuthorId, blankAuthorId] = duel.authorIds;
    expect(soloAuthorId).toBeDefined();
    expect(blankAuthorId).toBeDefined();
    const soloAuthor = FIVE.find((p) => p.id === soloAuthorId)!;
    const soloText = `${soloAuthor.nickname} punchline`;

    // Everyone but one duelist submits; the opponent never shows up.
    for (const player of FIVE) {
      if (current.phase !== "writing") break;
      if (player.id === blankAuthorId) continue;
      for (const prompt of viewOf(current, viewerOf(player)).myPrompts) {
        if (current.phase !== "writing") break;
        void prompt;
        current = noError(
          act(ctx, current, actorOf(player), {
            type: "submit_caption",
            text: `${player.nickname} punchline`,
          }),
        );
      }
    }
    expect(current.phase).toBe("writing");
    current = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(current.phase).toBe("voting");
    expect(current.currentMatchupIndex).toBe(0);

    // All three outside voters pile onto the lone caption: 3 votes, 100% share.
    const voters = FIVE.filter((p) => !duel.authorIds.includes(p.id));
    expect(voters).toHaveLength(3);
    for (const voter of voters) {
      if (current.phase !== "voting") break;
      const pick = viewOf(current, viewerOf(voter)).voting!.captions.find(
        (c) => c.text === soloText,
      )!;
      current = noError(
        act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }),
      );
    }
    expect(current.phase).toBe("matchup_reveal");

    const reveal = viewOf(current, viewerOf(ADA)).matchupReveal!;
    expect(reveal.totalVotes).toBe(3);
    expect(reveal.cleanSweep).toBe(false);
    const soloEntry = reveal.entries.find((entry) => entry.authorId === soloAuthorId)!;
    expect(soloEntry).toMatchObject({
      voteCount: 3,
      votePercent: 100,
      votePoints: 300,
      knockoutBonus: 0,
      pointsAwarded: 300,
      isWinner: true,
      isCleanSweep: false,
    });
    const blankEntry = reveal.entries.find((entry) => entry.authorId === blankAuthorId)!;
    expect(blankEntry).toMatchObject({ isBlank: true, pointsAwarded: 0 });
    expect(current.knockoutTotal).toBe(0);
    expect(current.participantScores[soloAuthorId!]).toBe(300);
  });

  it("skips a zero-caption duel instead of scheduling a dead voting timer", () => {
    const { ctx, state } = start(FIVE, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    expect(current.matchups).toHaveLength(2);
    const deadDuel = current.matchups[0]!;
    expect(deadDuel.kind).toBe("duel");
    expect(deadDuel.authorIds).toHaveLength(2);
    const deadAuthorIds = new Set(deadDuel.authorIds);

    // Only the 3-way clash submits: the opening duel has zero captions.
    for (const player of FIVE) {
      if (current.phase !== "writing") break;
      if (deadAuthorIds.has(player.id)) continue;
      for (const prompt of viewOf(current, viewerOf(player)).myPrompts) {
        if (current.phase !== "writing") break;
        void prompt;
        current = noError(
          act(ctx, current, actorOf(player), {
            type: "submit_caption",
            text: `${player.nickname} three-way punchline`,
          }),
        );
      }
    }
    expect(current.phase).toBe("writing");

    // Closing writing jumps straight to the playable clash — never the dead duel.
    const closed = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(closed.error).toBeUndefined();
    current = closed.state;
    expect(current.phase).toBe("voting");
    expect(current.currentMatchupIndex).toBe(1);
    expect(current.matchups[0]?.reveal).toBeNull();
    const votingTimers = (closed.effects ?? []).filter(
      (effect) =>
        effect.type === "schedule_timer" && effect.timerId === BANTER_VOTING_TIMER_ID,
    );
    expect(votingTimers).toHaveLength(1);
    expect(viewOf(current, viewerOf(ADA)).voting?.matchupIndex).toBe(1);

    // The dead duel's authors are the voters for the remaining clash.
    const voters = FIVE.filter((p) => deadAuthorIds.has(p.id));
    expect(viewOf(current, viewerOf(voters[0]!)).voting?.eligibleVoterCount).toBe(2);
    for (const voter of voters) {
      if (current.phase !== "voting") break;
      const pick = viewOf(current, viewerOf(voter)).voting!.captions.find((c) => !c.isBlank)!;
      current = noError(
        act(ctx, current, actorOf(voter), { type: "vote_caption", captionId: pick.captionId }),
      );
    }
    expect(current.phase).toBe("matchup_reveal");
    expect(current.currentMatchupIndex).toBe(1);
    expect(current.matchupsPlayed).toBe(1);

    const toScores = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(toScores.error).toBeUndefined();
    current = toScores.state;
    expect(current.phase).toBe("round_scores");
    const summary = viewOf(current, viewerOf(ADA)).roundSummary!;
    expect(summary.matchups).toHaveLength(1);
    expect(summary.matchups[0]?.matchupIndex).toBe(1);
  });

  it("skips a zero-caption duel on writing-timer expiry too, and a fully silent duel round goes to round_scores", () => {
    const { ctx, state } = start(FIVE, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = openWriting(ctx, state);
    const deadAuthorIds = new Set(current.matchups[0]!.authorIds);
    for (const player of FIVE) {
      if (current.phase !== "writing") break;
      if (deadAuthorIds.has(player.id)) continue;
      current = noError(
        act(ctx, current, actorOf(player), {
          type: "submit_caption",
          text: `${player.nickname} only clash`,
        }),
      );
    }
    expect(current.phase).toBe("writing");

    const expired = handleTimer(current, BANTER_WRITING_TIMER_ID);
    expect(expired.error).toBeUndefined();
    expect(expired.state.phase).toBe("voting");
    expect(expired.state.currentMatchupIndex).toBe(1);

    // If nobody in a duel round submits anything, skip straight to round_scores.
    const silent = start(FIVE, { packIds: [SINGLE_PACK], roundCount: 2 });
    const silentWriting = openWriting(silent.ctx, silent.state);
    const closed = act(silent.ctx, silentWriting, actorOf(MOD_GM), { type: "gm_next" });
    expect(closed.error).toBeUndefined();
    expect(closed.state.phase).toBe("round_scores");
    expect(
      (closed.effects ?? []).some(
        (effect) =>
          effect.type === "schedule_timer" && effect.timerId === BANTER_VOTING_TIMER_ID,
      ),
    ).toBe(false);
  });

  it("shows a sitting-out notice to competing players who cannot vote in the clash", () => {
    const { ctx, state } = start([ADA, BEN, CY, MOD_GM], { packIds: [SINGLE_PACK] });
    let current = openWriting(ctx, state);
    for (const player of [ADA, BEN, CY]) {
      current = noError(
        act(ctx, current, actorOf(player), {
          type: "submit_caption",
          text: `${player.nickname} clash caption`,
        }),
      );
    }
    expect(current.phase).toBe("voting");

    // A co-host demoted to playing mid-voting is competing but has no prompt/vote.
    const demoted = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: MOD_GM.id,
      isGm: false,
      gmMode: "playing",
    }).state;
    expect(demoted.phase).toBe("voting");
    const demotedPlayer: GameParticipant = { ...MOD_GM, isGm: false, gmMode: "playing" };
    const demotedView = viewOf(demoted, viewerOf(demotedPlayer));
    expect(demotedView.isCompeting).toBe(true);
    expect(demotedView.isModerating).toBe(false);
    expect(demotedView.voting?.canVote).toBe(false);
    expect(demotedView.voting?.myVoteCaptionId).toBeNull();
    expect(demotedView.voting?.isAuthor).toBe(false);
    expect(banterVotingNotice(demotedView, demotedView.voting!)).toBe("sitting_out");

    // A mid-round joiner gets the same notice.
    const joined = handleParticipantChange(ctx, demoted, {
      type: "joined",
      participant: DEE,
    }).state;
    const joinerView = viewOf(joined, viewerOf(DEE));
    expect(joinerView.voting?.canVote).toBe(false);
    expect(banterVotingNotice(joinerView, joinerView.voting!)).toBe("sitting_out");

    // Eligible voters still see the voting prompt; a paused clash shows no note.
    const adaView = viewOf(joined, viewerOf(ADA));
    expect(banterVotingNotice(adaView, adaView.voting!)).toBe("can_vote");
    const paused = noError(act(ctx, joined, actorOf(MOD_GM), { type: "gm_pause_toggle" }));
    const pausedView = viewOf(paused, viewerOf(ADA));
    expect(pausedView.paused).toBe(true);
    expect(banterVotingNotice(pausedView, pausedView.voting!)).toBeNull();
    const pausedJoiner = viewOf(paused, viewerOf(DEE));
    expect(banterVotingNotice(pausedJoiner, pausedJoiner.voting!)).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* QA regression fixes                                                        */
/* -------------------------------------------------------------------------- */

describe("Banter Battle QA regression fixes", () => {
  it("starts round 1 with no previous ranks so no phantom rank arrows appear", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], roundCount: 2 });
    expect(state.previousRanks).toEqual({});
    const writing = openWriting(ctx, state);
    expect(writing.previousRanks).toEqual({});

    const afterRound1 = playRound(ctx, writing, players, {
      textFor: (player) => `${player.nickname} caption`,
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(afterRound1.participantScores).toMatchObject({ ada: 200, ben: 100 });
    expect(afterRound1.participantScores.cy ?? 0).toBe(0);
    const round1Rows = viewOf(afterRound1, viewerOf(ADA)).roundSummary?.standings ?? [];
    expect(round1Rows.every((row) => row.previousRank === undefined)).toBe(true);

    const round2Writing = nextRound(ctx, afterRound1);
    expect(round2Writing.roundIndex).toBe(1);
    expect(round2Writing.previousRanks).toEqual({ ada: 1, ben: 2, cy: 3 });
  });

  it("emits a scoreless podium when every player finishes on zero", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, {
      packIds: [SINGLE_PACK],
      roundCount: 2,
      matchupMode: "all_in",
    });
    const zeroChooser = () => undefined;
    let current = playRound(ctx, state, players, {
      textFor: (player) => `${player.nickname} caption`,
      chooser: zeroChooser,
    });
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current);
    current = playRound(ctx, current, players, {
      textFor: (player) => `${player.nickname} caption`,
      chooser: zeroChooser,
    });
    expect(current.phase).toBe("round_scores");
    const finished = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(finished.phase).toBe("final_podium");

    const view = viewOf(finished, viewerOf(ADA));
    expect(view.podium?.winnerLabel).toBe("No points scored");
    expect(view.podium?.winnerNames).toEqual([]);
    expect(view.podium?.summary).toBe("Nobody landed a point this game!");
    expect(view.podium?.highlights.some((h) => h.label === "Banter Champion")).toBe(false);
    expect(view.podium?.highlights[0]?.label).toBe("Banter Knockouts");
    expect(view.podium?.standings).toHaveLength(3);
    expect(view.podium?.standings.every((row) => row.score === 0 && row.rank === 1)).toBe(true);
  });

  it("labels a positive tie as Joint Champions on the podium", () => {
    const players = [ADA, BEN];
    const { ctx, state } = start(players, {
      packIds: [SINGLE_PACK],
      roundCount: 2,
    });
    let current = playRound(ctx, state, players);
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current);
    current = playRound(ctx, current, players);
    expect(current.phase).toBe("round_scores");
    expect(current.participantScores).toMatchObject({ ada: 300, ben: 300 });

    const finished = noError(act(ctx, current, actorOf(MOD_GM), { type: "gm_next" }));
    expect(finished.phase).toBe("final_podium");
    const view = viewOf(finished, viewerOf(ADA));
    expect(view.podium?.winnerNames).toEqual(["Ada", "Ben"]);
    expect(view.podium?.highlights[0]).toEqual({
      label: "Joint Champions",
      value: "Ada & Ben · 300 pts",
    });
  });

  it("auto-finalizes an all-blank All-In clash without a dead voting timer", () => {
    const { ctx, state } = start([ADA, BEN, CY], {
      packIds: [SINGLE_PACK],
      roundCount: 2,
      matchupMode: "all_in",
    });
    const writing = openWriting(ctx, state);
    const closed = act(ctx, writing, actorOf(MOD_GM), { type: "gm_next" });
    expect(closed.error).toBeUndefined();
    expect(closed.state.phase).toBe("matchup_reveal");
    expect(closed.state.currentMatchupIndex).toBe(0);
    expect(
      (closed.effects ?? []).some(
        (effect) =>
          effect.type === "schedule_timer" && effect.timerId === BANTER_VOTING_TIMER_ID,
      ),
    ).toBe(false);
    const reveal = viewOf(closed.state, viewerOf(ADA)).matchupReveal!;
    expect(reveal.totalVotes).toBe(0);
    expect(reveal.entries.every((entry) => entry.isBlank)).toBe(true);
    expect(closed.state.matchupsPlayed).toBe(1);

    // The notice helper stays quiet when every caption on the board is blank.
    expect(
      banterVotingNotice(
        { isCompeting: true, isModerating: false, paused: false },
        {
          canVote: false,
          myVoteCaptionId: null,
          isAuthor: true,
          kind: "all_in",
          captions: [{ isBlank: true }, { isBlank: true }],
        },
      ),
    ).toBeNull();
  });
});

describe("Banter Round 4 regressions", () => {
  it("rejects zero-width-space-only captions and stores stripped text (R2-6)", () => {
    const { ctx, state: intro } = start([ADA, BEN, CY], { packIds: [SINGLE_PACK] });
    const writing = openWriting(ctx, intro);

    const rejected = act(ctx, writing, actorOf(ADA), {
      type: "submit_caption",
      text: "\u200B\u200C\u200D\u2060\uFEFF",
    });
    expect(rejected.error).toBe("Write a punchline before submitting.");
    expect(rejected.state.matchups[0]?.captions).toEqual({});
    expect(viewOf(rejected.state, viewerOf(ADA)).writingProgress?.submittedCount).toBe(0);

    const accepted = act(ctx, writing, actorOf(ADA), {
      type: "submit_caption",
      text: "jollof\u200B never\u2060 lies",
    });
    expect(accepted.error).toBeUndefined();
    expect(viewOf(accepted.state, viewerOf(ADA)).myPrompts[0]?.caption).toBe(
      "jollof never lies",
    );
  });
});

describe("Banter Round 5 regressions", () => {
  it("keeps a scored player who switches to moderating on standings, score rows and podium (R3-02)", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = playRound(ctx, state, players, {
      textFor: (player) => player.nickname + " caption",
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(current.phase).toBe("round_scores");
    expect(current.participantScores).toMatchObject({ ada: 200, ben: 100 });

    const switched = handleParticipantChange(ctx, current, {
      type: "gm_changed",
      participantId: ADA.id,
      isGm: true,
      gmMode: "moderating",
    }).state;

    const board = getLeaderboard(switched);
    expect(board.entries.find((entry) => entry.id === "ada")).toMatchObject({
      score: 200,
      badge: "Leading",
    });

    const summaryView = viewOf(switched, viewerOf(BEN));
    expect(
      summaryView.roundSummary?.standings.find((row) => row.participantId === "ada"),
    ).toMatchObject({
      score: 200,
      roundPoints: 200,
      rank: 1,
    });

    // Round 2: the former player stays off writing/voting eligibility.
    current = nextRound(ctx, switched);
    expect(current.phase).toBe("writing");
    expect(viewOf(current, viewerOf(BEN)).isCompeting).toBe(true);
    current = playRound(ctx, current, [BEN, CY]);
    expect(current.phase).toBe("round_scores");

    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    const finished = noError(podiumResult);
    expect(finished.phase).toBe("final_podium");
    const commit = (podiumResult.effects ?? []).find((e) => e.type === "commit_result");
    if (!commit || commit.type !== "commit_result") throw new Error("missing commit_result");
    expect(commit.result.standings.find((s) => s.participantId === "ada")).toMatchObject({
      rawScore: 200,
    });
    const podiumView = viewOf(finished, STAGE_VIEWER);
    expect(
      podiumView.podium?.standings.find((row) => row.participantId === "ada")?.score,
    ).toBe(200);
    expect(getLeaderboard(finished).entries.find((entry) => entry.id === "ada")?.score).toBe(200);
  });
});

describe("Banter Round 6 regressions", () => {
  it("R6-06: refreshes the stored podium when a podium player is kicked or changes role", () => {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start(players, { packIds: [SINGLE_PACK], roundCount: 2 });
    let current = playRound(ctx, state, players, {
      textFor: (player) => `${player.nickname} caption`,
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben caption");
        return voting.captions.find((c) => c.text === "Ada caption");
      },
    });
    expect(current.phase).toBe("round_scores");
    current = nextRound(ctx, current);
    current = playRound(ctx, current, players, {
      textFor: (player) => `${player.nickname} finale caption`,
      chooser: (voting, voter) => {
        if (voter.id === "ada") return voting.captions.find((c) => c.text === "Ben finale caption");
        return voting.captions.find((c) => c.text === "Ada finale caption");
      },
    });
    expect(current.phase).toBe("round_scores");
    expect(current.participantScores).toMatchObject({ ada: 600, ben: 300 });
    expect(current.participantScores.cy ?? 0).toBe(0);

    const podiumResult = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    const finished = noError(podiumResult);
    expect(finished.phase).toBe("final_podium");
    expect(viewOf(finished, STAGE_VIEWER).podium?.winnerLabel).toBe("Ada");

    // Kick the champion while the podium is showing.
    const kicked = handleParticipantChange(ctx, finished, {
      type: "left",
      participantId: "ada",
    });
    expect(kicked.error).toBeUndefined();
    expect(kicked.state.phase).toBe("final_podium");
    expect((kicked.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(false);
    const kickedPodium = viewOf(kicked.state, STAGE_VIEWER).podium!;
    expect(kickedPodium.winnerLabel).not.toBe("Ada");
    expect(kickedPodium.winnerNames).toEqual(["Ben"]);
    expect(kickedPodium.standings.some((row) => row.participantId === "ada")).toBe(false);
    expect(kickedPodium.highlights[0]).toEqual({ label: "Banter Champion", value: "Ben · 300 pts" });
    expect(JSON.stringify(kickedPodium)).not.toContain("Ada");

    // Demoting a 0-score player to moderating also refreshes without re-committing.
    const gmChanged = handleParticipantChange(ctx, kicked.state, {
      type: "gm_changed",
      participantId: "cy",
      isGm: true,
      gmMode: "moderating",
    });
    expect((gmChanged.effects ?? []).some((effect) => effect.type === "commit_result")).toBe(false);
    expect(gmChanged.state.phase).toBe("final_podium");
    const afterGmChange = viewOf(gmChanged.state, STAGE_VIEWER).podium!;
    expect(afterGmChange.standings.map((row) => row.participantId)).toEqual(["ben"]);
    expect(afterGmChange.winnerLabel).toBe("Ben");
  });
});


/* -------------------------------------------------------------------------- */
/* Post-podium late joins & podium refresh (QA7-02, R7-02)                    */
/* -------------------------------------------------------------------------- */

describe("Banter Battle post-podium roster guards", () => {
  function playToPodium() {
    const players = [ADA, BEN, CY];
    const { ctx, state } = start([...players, MOD_GM], {
      packIds: [SINGLE_PACK],
      roundCount: 2,
    });
    let current = state;
    for (let round = 0; round < 2; round += 1) {
      current = playRound(ctx, current, players, {
        textFor: (player) => `${player.nickname} caption ${round + 1}`,
        chooser: (voting, voter) => {
          if (voter.id === "ada") {
            return voting.captions.find((c) => c.text.startsWith("Ben caption"));
          }
          return voting.captions.find((c) => c.text.startsWith("Ada caption"));
        },
      });
      expect(current.phase).toBe("round_scores");
      if (round < 1) current = nextRound(ctx, current);
    }
    const podium = act(ctx, current, actorOf(MOD_GM), { type: "gm_next" });
    expect(podium.state.phase).toBe("final_podium");
    return { ctx, state: podium.state };
  }

  it("does not insert a post-podium late joiner or moderator into the leaderboard (QA7-02)", () => {
    const { ctx, state } = playToPodium();
    const late = participant("late", { nickname: "Late", avatarColor: "rust", avatarIcon: "op_blitz" });
    const joined = handleParticipantChange(ctx, state, { type: "joined", participant: late }).state;
    expect(joined.roster.some((p) => p.id === "late")).toBe(true);
    expect(joined.roster.find((p) => p.id === "late")?.competing).toBe(false);
    expect(getLeaderboard(joined).entries.map((e) => e.id)).not.toContain("late");
    expect(viewOf(joined, STAGE_VIEWER).podium?.standings.map((r) => r.participantId)).not.toContain(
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

    const tampered = {
      ...renamed.state,
      roster: renamed.state.roster.map((p) =>
        p.id === "ada" ? { ...p, nickname: "GM Refresh Ada" } : p,
      ),
    };
    const gmSwitched = handleParticipantChange(ctx, tampered, {
      type: "gm_changed",
      participantId: "gm-mod",
      isGm: true,
      gmMode: "playing",
    });
    expect((gmSwitched.effects ?? []).some((e) => e.type === "commit_result")).toBe(false);
    expect(gmSwitched.state.podium?.winnerLabel).toBe("GM Refresh Ada");
  });
});
