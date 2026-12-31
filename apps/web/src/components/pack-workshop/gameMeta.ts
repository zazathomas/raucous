import type {
  BanterRoundType,
  ContentPackMeta,
  DoOrDrinkCardType,
  LastPeekPaletteKey,
  NaWhoSpice,
} from "@raucous/shared";

import { BUILTIN_TRIVIA_SUBCATEGORIES, DEFAULT_TRIVIA_SUBCATEGORY } from "./samples";
import type { WorkshopGameId } from "./types";

/* -------------------------------------------------------------------------- */
/* Game metadata for the 14 Workshop families                                 */
/* -------------------------------------------------------------------------- */

export const WORKSHOP_GAME_IDS: readonly WorkshopGameId[] = [
  "trivia",
  "charades",
  "imposter",
  "debate",
  "npat",
  "taboo",
  "nawho",
  "banter",
  "doordrink",
  "wavelength",
  "wordshake",
  "riddles",
  "lastpeek",
  "doodledrift",
];

export interface GameMeta {
  label: string;
  fullLabel?: string;
  packNoun: "pack" | "deck";
  packNounCap: "Pack" | "Deck";
  itemNoun: string;
  itemNounPlural: string;
  defaultCategory: string;
  titlePlaceholder: string;
  tone: "neutral" | "terracotta" | "sage" | "ochre" | "cobalt" | "plum";
}

export const GAME_META: Record<WorkshopGameId, GameMeta> = {
  trivia: {
    label: "Trivia",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "question",
    itemNounPlural: "questions",
    defaultCategory: DEFAULT_TRIVIA_SUBCATEGORY,
    titlePlaceholder: "Friday Night Trivia",
    tone: "cobalt",
  },
  charades: {
    label: "Charades",
    packNoun: "deck",
    packNounCap: "Deck",
    itemNoun: "prompt",
    itemNounPlural: "prompts",
    defaultCategory: "Naija Party",
    titlePlaceholder: "Campfire Charades",
    tone: "neutral",
  },
  imposter: {
    label: "Imposter",
    packNoun: "deck",
    packNounCap: "Deck",
    itemNoun: "word",
    itemNounPlural: "words",
    defaultCategory: "Naija Table",
    titlePlaceholder: "Secret Word Night",
    tone: "plum",
  },
  debate: {
    label: "Debate",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "topic",
    itemNounPlural: "topics",
    defaultCategory: "Naija & Pop Culture",
    titlePlaceholder: "Spicy Hot Takes",
    tone: "cobalt",
  },
  npat: {
    label: "NPAT",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "category",
    itemNounPlural: "categories",
    defaultCategory: "Naija Edition",
    titlePlaceholder: "Owambe Columns",
    tone: "ochre",
  },
  taboo: {
    label: "Taboo",
    packNoun: "deck",
    packNounCap: "Deck",
    itemNoun: "card",
    itemNounPlural: "cards",
    defaultCategory: "No Talk Am! (Naija)",
    titlePlaceholder: "Taboo Naija Classics",
    tone: "terracotta",
  },
  nawho: {
    label: "Most Likely",
    fullLabel: "Most Likely To…",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "prompt",
    itemNounPlural: "prompts",
    defaultCategory: "Na Who? (Naija)",
    titlePlaceholder: "Most Likely To… Naija Group Chat",
    tone: "sage",
  },
  banter: {
    label: "Banter",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "prompt",
    itemNounPlural: "prompts",
    defaultCategory: "Naija Banter",
    titlePlaceholder: "Lagos Caption Clash",
    tone: "plum",
  },
  doordrink: {
    label: "Do or Drink",
    packNoun: "deck",
    packNounCap: "Deck",
    itemNoun: "card",
    itemNounPlural: "cards",
    defaultCategory: "Naija Edition",
    titlePlaceholder: "Friday After Dark",
    tone: "terracotta",
  },
  wavelength: {
    label: "On The Dial",
    packNoun: "deck",
    packNounCap: "Deck",
    itemNoun: "spectrum",
    itemNounPlural: "spectrums",
    defaultCategory: "Naija Edition",
    titlePlaceholder: "Friday Night Spectrums",
    tone: "terracotta",
  },
  wordshake: {
    label: "Word Shake",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "word",
    itemNounPlural: "words",
    defaultCategory: "Bonus Word",
    titlePlaceholder: "Word Shake Bonus Words",
    tone: "sage",
  },
  riddles: {
    label: "Riddles",
    fullLabel: "Riddle Me This",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "riddle",
    itemNounPlural: "riddles",
    defaultCategory: "Classic",
    titlePlaceholder: "Friday Night Riddles",
    tone: "plum",
  },
  lastpeek: {
    label: "Last Peek",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "arena",
    itemNounPlural: "arenas",
    defaultCategory: "Night Ops",
    titlePlaceholder: "Rooftop Showdown Arenas",
    tone: "terracotta",
  },
  doodledrift: {
    label: "Doodle Drift",
    packNoun: "pack",
    packNounCap: "Pack",
    itemNoun: "prompt",
    itemNounPlural: "prompts",
    defaultCategory: "Naija Sketch Chaos",
    titlePlaceholder: "Naija Sketchbook Chaos Prompts",
    tone: "terracotta",
  },
};

export const DOORDRINK_TYPE_OPTIONS: ReadonlyArray<{ value: DoOrDrinkCardType; label: string }> = [
  { value: "solo", label: "Solo Hot-Seat" },
  { value: "table", label: "Table-Wide" },
];

export const DOORDRINK_SHOT_OPTIONS: ReadonlyArray<{ value: 1 | 2 | 3; label: string }> = [
  { value: 1, label: "1 Shot" },
  { value: 2, label: "2 Shots" },
  { value: 3, label: "3 Shots" },
];

export const SPICE_OPTIONS: ReadonlyArray<{ value: NaWhoSpice; label: string }> = [
  { value: "chill", label: "Chill" },
  { value: "chaos", label: "Chaos" },
  { value: "spicy", label: "Spicy" },
];

export const ROUND_TYPE_OPTIONS: ReadonlyArray<{ value: BanterRoundType; label: string }> = [
  { value: "standard", label: "Standard" },
  { value: "final", label: "Final Round" },
];

export const LASTPEEK_PALETTE_OPTIONS: ReadonlyArray<{
  value: LastPeekPaletteKey;
  label: string;
}> = [
  { value: "rooftop", label: "Rooftop" },
  { value: "courtyard", label: "Courtyard" },
  { value: "arcade", label: "Arcade" },
  { value: "harbor", label: "Harbor" },
  { value: "neon", label: "Neon" },
  { value: "market", label: "Market" },
];

export function subcategoryKey(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Subcategory options for a game family: built-in house subcategories (Trivia only)
 * and built-in pack categories in house order, then custom ones alphabetically (deduped).
 */
export function mergeSubcategories(packs: ContentPackMeta[], gameId: WorkshopGameId): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  if (gameId === "trivia") {
    for (const name of BUILTIN_TRIVIA_SUBCATEGORIES) {
      const key = subcategoryKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(name);
    }
  }

  const custom: string[] = [];
  for (const pack of packs) {
    if (pack.gameId !== gameId) continue;
    const name = pack.category.trim();
    if (!name) continue;
    const key = subcategoryKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    if (gameId !== "trivia" && pack.isBuiltin) {
      merged.push(name);
    } else {
      custom.push(name);
    }
  }

  custom.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return [...merged, ...custom];
}

/**
 * Subcategory options shown in the editor / import pickers: the merged list,
 * with the game's default category guaranteed to appear first for non-trivia games.
 */
export function subcategoryOptions(
  packs: ContentPackMeta[],
  gameId: WorkshopGameId,
): string[] {
  const merged = mergeSubcategories(packs, gameId);
  if (gameId === "trivia") return merged;
  const defaultCategory = GAME_META[gameId].defaultCategory;
  const defaultKey = subcategoryKey(defaultCategory);
  if (merged.some((name) => subcategoryKey(name) === defaultKey)) return merged;
  return [defaultCategory, ...merged];
}
