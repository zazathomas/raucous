import { useCallback, useState } from "react";

import type {
  BanterRoundType,
  ContentPackFull,
  Difficulty,
  DoOrDrinkCardType,
  NaWhoSpice,
} from "@raucous/shared";

import { GAME_META } from "./gameMeta";
import {
  DEFAULT_DEBATE_CATEGORY,
  DEFAULT_TRIVIA_SUBCATEGORY,
  parseBulkBanter,
  parseBulkDoodleDriftPrompts,
  parseBulkLastPeekArenas,
  parseBulkDoOrDrink,
  parseBulkNaWho,
  parseBulkNpat,
  parseBulkPrompts,
  parseBulkRiddles,
  parseBulkSpectra,
  parseBulkTaboo,
  parseBulkTopics,
  parseBulkWords,
  parseBulkWordShakeWords,
} from "./samples";
import {
  banterDraftToPayload,
  charadesDraftToPayload,
  convertPackItems,
  createBlankBanter,
  createBlankCharades,
  createBlankDebate,
  createBlankDoodleDriftPrompt,
  createBlankDoOrDrink,
  createBlankImposter,
  createBlankLastPeekArena,
  createBlankNaWho,
  createBlankNpat,
  createBlankRiddle,
  createBlankSpectrum,
  createBlankTaboo,
  createBlankTrivia,
  createBlankWordShake,
  debateDraftToPayload,
  doodleDriftPromptDraftToPayload,
  doOrDrinkDraftToPayload,
  imposterDraftToPayload,
  isBlankBanterDraft,
  isBlankCharadesDraft,
  isBlankDebateDraft,
  isBlankDoodleDriftPromptDraft,
  isBlankDoOrDrinkDraft,
  isBlankImposterDraft,
  isBlankLastPeekArenaDraft,
  isBlankNaWhoDraft,
  isBlankNpatDraft,
  isBlankRiddleDraft,
  isBlankSpectrumDraft,
  isBlankTabooDraft,
  isBlankWordShakeDraft,
  lastpeekArenaDraftToPayload,
  naWhoDraftToPayload,
  npatDraftToPayload,
  riddleDraftToPayload,
  tabooDraftToPayload,
  triviaDraftToPayload,
  wavelengthDraftToPayload,
  wordshakeDraftToPayload,
} from "./types";
import type {
  BanterDraft,
  CharadesDraft,
  DebateDraft,
  DoodleDriftPromptDraft,
  DoOrDrinkDraft,
  ImposterDraft,
  LastPeekArenaDraft,
  NaWhoDraft,
  NpatDraft,
  RiddleDraft,
  SpectrumDraft,
  TabooDraft,
  TriviaDraft,
  WordShakeDraft,
  WorkshopGameId,
} from "./types";

type DraftResult = { ok: true; value: unknown } | { ok: false; error: string };

/** Run a per-game draft converter over every item, stopping at the first problem. */
function collectItems<Draft>(
  drafts: Draft[],
  convert: (draft: Draft, index: number) => DraftResult,
  category: string,
): BuildSaveResult {
  const items: unknown[] = [];
  for (let index = 0; index < drafts.length; index++) {
    const draft = drafts[index];
    if (!draft) continue;
    const result = convert(draft, index);
    if (!result.ok) return { ok: false, error: result.error };
    items.push(result.value);
  }
  return { ok: true, items, category };
}

export type BuildSaveResult =
  | { ok: true; items: unknown[]; category: string }
  | { ok: false; error: string };

export interface PackEditorHandle {
  /* Pack meta */
  draftId: string | null;
  draftTitle: string;
  setDraftTitle: (value: string) => void;
  draftDescription: string;
  setDraftDescription: (value: string) => void;
  draftCategory: string;
  setDraftCategory: (value: string) => void;

  /* Draft items */
  draftTrivia: TriviaDraft[];
  draftCharades: CharadesDraft[];
  draftImposter: ImposterDraft[];
  draftDebate: DebateDraft[];
  draftNpat: NpatDraft[];
  draftTaboo: TabooDraft[];
  draftNaWho: NaWhoDraft[];
  draftBanter: BanterDraft[];
  draftDoOrDrink: DoOrDrinkDraft[];
  draftWavelength: SpectrumDraft[];
  draftWordShake: WordShakeDraft[];
  draftRiddles: RiddleDraft[];
  draftLastPeekArenas: LastPeekArenaDraft[];
  draftDoodleDriftPrompts: DoodleDriftPromptDraft[];

  /* Bulk paste state */
  bulkText: string;
  setBulkText: (value: string) => void;
  bulkCategory: string;
  setBulkCategory: (value: string) => void;
  bulkDifficulty: Difficulty;
  setBulkDifficulty: (value: Difficulty) => void;
  bulkSpice: NaWhoSpice;
  setBulkSpice: (value: NaWhoSpice) => void;
  bulkRoundType: BanterRoundType;
  setBulkRoundType: (value: BanterRoundType) => void;
  bulkDoOrDrinkType: DoOrDrinkCardType;
  setBulkDoOrDrinkType: (value: DoOrDrinkCardType) => void;
  bulkDoOrDrinkShots: 1 | 2 | 3;
  setBulkDoOrDrinkShots: (value: 1 | 2 | 3) => void;

  /* Status */
  saving: boolean;
  setSaving: (value: boolean) => void;
  editorError: string | null;
  setEditorError: (value: string | null) => void;

  /* Per-game item mutations */
  updateTriviaItem: (index: number, patch: Partial<TriviaDraft>) => void;
  removeTriviaItem: (index: number) => void;
  addTriviaItem: () => void;
  updateCharadesItem: (index: number, patch: Partial<CharadesDraft>) => void;
  removeCharadesItem: (index: number) => void;
  addCharadesItem: () => void;
  updateImposterItem: (index: number, patch: Partial<ImposterDraft>) => void;
  removeImposterItem: (index: number) => void;
  addImposterItem: () => void;
  updateDebateItem: (index: number, patch: Partial<DebateDraft>) => void;
  removeDebateItem: (index: number) => void;
  addDebateItem: () => void;
  updateNpatItem: (index: number, patch: Partial<NpatDraft>) => void;
  removeNpatItem: (index: number) => void;
  addNpatItem: () => void;
  updateTabooItem: (index: number, patch: Partial<TabooDraft>) => void;
  removeTabooItem: (index: number) => void;
  addTabooItem: () => void;
  updateNaWhoItem: (index: number, patch: Partial<NaWhoDraft>) => void;
  removeNaWhoItem: (index: number) => void;
  addNaWhoItem: () => void;
  updateBanterItem: (index: number, patch: Partial<BanterDraft>) => void;
  removeBanterItem: (index: number) => void;
  addBanterItem: () => void;
  updateDoOrDrinkItem: (index: number, patch: Partial<DoOrDrinkDraft>) => void;
  removeDoOrDrinkItem: (index: number) => void;
  addDoOrDrinkItem: () => void;
  updateWavelengthItem: (index: number, patch: Partial<SpectrumDraft>) => void;
  removeWavelengthItem: (index: number) => void;
  addWavelengthItem: () => void;
  updateWordShakeItem: (index: number, patch: Partial<WordShakeDraft>) => void;
  removeWordShakeItem: (index: number) => void;
  addWordShakeItem: () => void;
  updateRiddleItem: (index: number, patch: Partial<RiddleDraft>) => void;
  removeRiddleItem: (index: number) => void;
  addRiddleItem: () => void;
  updateLastPeekArenaItem: (index: number, patch: Partial<LastPeekArenaDraft>) => void;
  removeLastPeekArenaItem: (index: number) => void;
  addLastPeekArenaItem: () => void;
  updateDoodleDriftPromptItem: (
    index: number,
    patch: Partial<DoodleDriftPromptDraft>,
  ) => void;
  removeDoodleDriftPromptItem: (index: number) => void;
  addDoodleDriftPromptItem: () => void;

  /* Bulk paste appends */
  addBulkNpat: () => void;
  addBulkTaboo: () => void;
  addBulkNaWho: () => void;
  addBulkBanter: () => void;
  addBulkDoOrDrink: () => void;
  addBulkSpectra: () => void;
  addBulkWordShake: () => void;
  addBulkRiddles: () => void;
  addBulkLastPeekArenas: () => void;
  addBulkDoodleDriftPrompts: () => void;
  addBulkTopics: () => void;
  addBulkWords: () => void;
  addBulkPrompts: () => void;

  /* Lifecycle */
  startNewPack: (gameId: WorkshopGameId) => void;
  loadFromPack: (pack: ContentPackFull, duplicate: boolean) => void;
  buildSavePayload: (gameId: WorkshopGameId) => BuildSaveResult;
}

/** Remap one item inside a draft list. */
function patchItem<T>(items: T[], index: number, patch: Partial<T>): T[] {
  return items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item));
}

/** Drop one item from a draft list. */
function dropItem<T>(items: T[], index: number): T[] {
  return items.filter((_, itemIndex) => itemIndex !== index);
}

/**
 * Holds every piece of draft-editor state for the Pack Workshop: the pack meta
 * fields, the nine per-game draft lists, bulk-paste controls and the conversions
 * between drafts and API payloads.
 */
export function usePackEditor(): PackEditorHandle {
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState("");
  const [draftCategory, setDraftCategory] = useState("");

  const [draftTrivia, setDraftTrivia] = useState<TriviaDraft[]>([]);
  const [draftCharades, setDraftCharades] = useState<CharadesDraft[]>([]);
  const [draftImposter, setDraftImposter] = useState<ImposterDraft[]>([]);
  const [draftDebate, setDraftDebate] = useState<DebateDraft[]>([]);
  const [draftNpat, setDraftNpat] = useState<NpatDraft[]>([]);
  const [draftTaboo, setDraftTaboo] = useState<TabooDraft[]>([]);
  const [draftNaWho, setDraftNaWho] = useState<NaWhoDraft[]>([]);
  const [draftBanter, setDraftBanter] = useState<BanterDraft[]>([]);
  const [draftDoOrDrink, setDraftDoOrDrink] = useState<DoOrDrinkDraft[]>([]);
  const [draftWavelength, setDraftWavelength] = useState<SpectrumDraft[]>([]);
  const [draftWordShake, setDraftWordShake] = useState<WordShakeDraft[]>([]);
  const [draftRiddles, setDraftRiddles] = useState<RiddleDraft[]>([]);
  const [draftLastPeekArenas, setDraftLastPeekArenas] = useState<LastPeekArenaDraft[]>([]);
  const [draftDoodleDriftPrompts, setDraftDoodleDriftPrompts] = useState<
    DoodleDriftPromptDraft[]
  >([]);

  const [bulkText, setBulkText] = useState("");
  const [bulkCategory, setBulkCategory] = useState("");
  const [bulkDifficulty, setBulkDifficulty] = useState<Difficulty>("medium");
  const [bulkSpice, setBulkSpice] = useState<NaWhoSpice>("chaos");
  const [bulkRoundType, setBulkRoundType] = useState<BanterRoundType>("standard");
  const [bulkDoOrDrinkType, setBulkDoOrDrinkType] = useState<DoOrDrinkCardType>("solo");
  const [bulkDoOrDrinkShots, setBulkDoOrDrinkShots] = useState<1 | 2 | 3>(1);

  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  /* ---------------------------------------------------------------- */
  /* Item mutations                                                    */
  /* ---------------------------------------------------------------- */

  const updateTriviaItem = useCallback((index: number, patch: Partial<TriviaDraft>) => {
    setDraftTrivia((prev) => patchItem(prev, index, patch));
  }, []);
  const removeTriviaItem = useCallback((index: number) => {
    setDraftTrivia((prev) => dropItem(prev, index));
  }, []);
  const addTriviaItem = useCallback(() => {
    setDraftTrivia((prev) => [...prev, createBlankTrivia()]);
  }, []);

  const updateCharadesItem = useCallback((index: number, patch: Partial<CharadesDraft>) => {
    setDraftCharades((prev) => patchItem(prev, index, patch));
  }, []);
  const removeCharadesItem = useCallback((index: number) => {
    setDraftCharades((prev) => dropItem(prev, index));
  }, []);
  const addCharadesItem = useCallback(() => {
    const fallbackCategory = draftCategory.trim() || bulkCategory.trim();
    setDraftCharades((prev) => [...prev, createBlankCharades(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateImposterItem = useCallback((index: number, patch: Partial<ImposterDraft>) => {
    setDraftImposter((prev) => patchItem(prev, index, patch));
  }, []);
  const removeImposterItem = useCallback((index: number) => {
    setDraftImposter((prev) => dropItem(prev, index));
  }, []);
  const addImposterItem = useCallback(() => {
    const fallbackCategory = draftCategory.trim() || bulkCategory.trim() || "Custom";
    setDraftImposter((prev) => [...prev, createBlankImposter(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateDebateItem = useCallback((index: number, patch: Partial<DebateDraft>) => {
    setDraftDebate((prev) => patchItem(prev, index, patch));
  }, []);
  const removeDebateItem = useCallback((index: number) => {
    setDraftDebate((prev) => dropItem(prev, index));
  }, []);
  const addDebateItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || DEFAULT_DEBATE_CATEGORY;
    setDraftDebate((prev) => [...prev, createBlankDebate(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateNpatItem = useCallback((index: number, patch: Partial<NpatDraft>) => {
    setDraftNpat((prev) => patchItem(prev, index, patch));
  }, []);
  const removeNpatItem = useCallback((index: number) => {
    setDraftNpat((prev) => dropItem(prev, index));
  }, []);
  const addNpatItem = useCallback(() => {
    setDraftNpat((prev) => [...prev, createBlankNpat()]);
  }, []);

  const updateTabooItem = useCallback((index: number, patch: Partial<TabooDraft>) => {
    setDraftTaboo((prev) => patchItem(prev, index, patch));
  }, []);
  const removeTabooItem = useCallback((index: number) => {
    setDraftTaboo((prev) => dropItem(prev, index));
  }, []);
  const addTabooItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.taboo.defaultCategory;
    setDraftTaboo((prev) => [...prev, createBlankTaboo(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateNaWhoItem = useCallback((index: number, patch: Partial<NaWhoDraft>) => {
    setDraftNaWho((prev) => patchItem(prev, index, patch));
  }, []);
  const removeNaWhoItem = useCallback((index: number) => {
    setDraftNaWho((prev) => dropItem(prev, index));
  }, []);
  const addNaWhoItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.nawho.defaultCategory;
    setDraftNaWho((prev) => [...prev, createBlankNaWho(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateBanterItem = useCallback((index: number, patch: Partial<BanterDraft>) => {
    setDraftBanter((prev) => patchItem(prev, index, patch));
  }, []);
  const removeBanterItem = useCallback((index: number) => {
    setDraftBanter((prev) => dropItem(prev, index));
  }, []);
  const addBanterItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.banter.defaultCategory;
    setDraftBanter((prev) => [...prev, createBlankBanter(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateDoOrDrinkItem = useCallback((index: number, patch: Partial<DoOrDrinkDraft>) => {
    setDraftDoOrDrink((prev) => patchItem(prev, index, patch));
  }, []);
  const removeDoOrDrinkItem = useCallback((index: number) => {
    setDraftDoOrDrink((prev) => dropItem(prev, index));
  }, []);
  const addDoOrDrinkItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.doordrink.defaultCategory;
    setDraftDoOrDrink((prev) => [...prev, createBlankDoOrDrink(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateWavelengthItem = useCallback((index: number, patch: Partial<SpectrumDraft>) => {
    setDraftWavelength((prev) => patchItem(prev, index, patch));
  }, []);
  const removeWavelengthItem = useCallback((index: number) => {
    setDraftWavelength((prev) => dropItem(prev, index));
  }, []);
  const addWavelengthItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.wavelength.defaultCategory;
    setDraftWavelength((prev) => [...prev, createBlankSpectrum(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateWordShakeItem = useCallback((index: number, patch: Partial<WordShakeDraft>) => {
    setDraftWordShake((prev) => patchItem(prev, index, patch));
  }, []);
  const removeWordShakeItem = useCallback((index: number) => {
    setDraftWordShake((prev) => dropItem(prev, index));
  }, []);
  const addWordShakeItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.wordshake.defaultCategory;
    setDraftWordShake((prev) => [...prev, createBlankWordShake(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateRiddleItem = useCallback((index: number, patch: Partial<RiddleDraft>) => {
    setDraftRiddles((prev) => patchItem(prev, index, patch));
  }, []);
  const removeRiddleItem = useCallback((index: number) => {
    setDraftRiddles((prev) => dropItem(prev, index));
  }, []);
  const addRiddleItem = useCallback(() => {
    const fallbackCategory =
      draftCategory.trim() || bulkCategory.trim() || GAME_META.riddles.defaultCategory;
    setDraftRiddles((prev) => [...prev, createBlankRiddle(fallbackCategory)]);
  }, [draftCategory, bulkCategory]);

  const updateLastPeekArenaItem = useCallback(
    (index: number, patch: Partial<LastPeekArenaDraft>) => {
      setDraftLastPeekArenas((prev) => patchItem(prev, index, patch));
    },
    [],
  );
  const removeLastPeekArenaItem = useCallback((index: number) => {
    setDraftLastPeekArenas((prev) => dropItem(prev, index));
  }, []);
  const addLastPeekArenaItem = useCallback(() => {
    setDraftLastPeekArenas((prev) => [...prev, createBlankLastPeekArena()]);
  }, []);

  const updateDoodleDriftPromptItem = useCallback(
    (index: number, patch: Partial<DoodleDriftPromptDraft>) => {
      setDraftDoodleDriftPrompts((prev) => patchItem(prev, index, patch));
    },
    [],
  );
  const removeDoodleDriftPromptItem = useCallback((index: number) => {
    setDraftDoodleDriftPrompts((prev) => dropItem(prev, index));
  }, []);
  const addDoodleDriftPromptItem = useCallback(() => {
    setDraftDoodleDriftPrompts((prev) => [...prev, createBlankDoodleDriftPrompt()]);
  }, []);

  /* ---------------------------------------------------------------- */
  /* Bulk paste appends                                                */
  /* ---------------------------------------------------------------- */

  const addBulkNpat = useCallback(() => {
    const parsed = parseBulkNpat(bulkText);
    if (parsed.length === 0) {
      setEditorError("Paste at least one column label (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftNpat((prev) => [...prev.filter((item) => !isBlankNpatDraft(item)), ...parsed]);
    setBulkText("");
  }, [bulkText]);

  const addBulkTaboo = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.taboo.defaultCategory;
    const parsed = parseBulkTaboo(bulkText, fallbackCategory, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError("Paste at least one card (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftTaboo((prev) => [...prev.filter((item) => !isBlankTabooDraft(item)), ...parsed]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkDifficulty, draftCategory]);

  const addBulkNaWho = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.nawho.defaultCategory;
    const parsed = parseBulkNaWho(bulkText, fallbackCategory, bulkSpice);
    if (parsed.length === 0) {
      setEditorError("Paste at least one prompt (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftNaWho((prev) => [...prev.filter((item) => !isBlankNaWhoDraft(item)), ...parsed]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkSpice, draftCategory]);

  const addBulkBanter = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.banter.defaultCategory;
    const parsed = parseBulkBanter(bulkText, fallbackCategory, bulkRoundType);
    if (parsed.length === 0) {
      setEditorError("Paste at least one prompt (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftBanter((prev) => [...prev.filter((item) => !isBlankBanterDraft(item)), ...parsed]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkRoundType, draftCategory]);

  const addBulkDoOrDrink = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.doordrink.defaultCategory;
    const parsed = parseBulkDoOrDrink(
      bulkText,
      fallbackCategory,
      bulkSpice,
      bulkDoOrDrinkType,
      bulkDoOrDrinkShots,
    );
    if (parsed.length === 0) {
      setEditorError("Paste at least one Do or Drink card (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftDoOrDrink((prev) => [
      ...prev.filter((item) => !isBlankDoOrDrinkDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkSpice, bulkDoOrDrinkType, bulkDoOrDrinkShots, draftCategory]);

  const addBulkSpectra = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.wavelength.defaultCategory;
    const parsed = parseBulkSpectra(bulkText, fallbackCategory, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError(
        "Paste at least one spectrum as Left | Right (one per line) before adding.",
      );
      return;
    }
    setEditorError(null);
    setDraftWavelength((prev) => [
      ...prev.filter((item) => !isBlankSpectrumDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkDifficulty, draftCategory]);

  const addBulkWordShake = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.wordshake.defaultCategory;
    const parsed = parseBulkWordShakeWords(bulkText, fallbackCategory);
    if (parsed.length === 0) {
      setEditorError(
        "Paste at least one word of 3 to 14 letters (A–Z only, one per line) before adding.",
      );
      return;
    }
    setEditorError(null);
    setDraftWordShake((prev) => [
      ...prev.filter((item) => !isBlankWordShakeDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, draftCategory]);

  const addBulkRiddles = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || GAME_META.riddles.defaultCategory;
    const parsed = parseBulkRiddles(bulkText, fallbackCategory, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError(
        "Paste at least one riddle as Riddle | Answer (optional: aliases, hint, explanation) before adding.",
      );
      return;
    }
    setEditorError(null);
    setDraftRiddles((prev) => [
      ...prev.filter((item) => !isBlankRiddleDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkDifficulty, draftCategory]);

  const addBulkLastPeekArenas = useCallback(() => {
    const parsed = parseBulkLastPeekArenas(bulkText);
    if (parsed.length === 0) {
      setEditorError(
        "Paste at least one arena as Name | Location | Left, Center, Right | Flavor before adding.",
      );
      return;
    }
    setEditorError(null);
    setDraftLastPeekArenas((prev) => [
      ...prev.filter((item) => !isBlankLastPeekArenaDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText]);

  const addBulkDoodleDriftPrompts = useCallback(() => {
    const parsed = parseBulkDoodleDriftPrompts(bulkText, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError(
        "Paste at least one prompt as Prompt | Decoy 1, Decoy 2, Decoy 3 (optional: difficulty, tag) before adding.",
      );
      return;
    }
    setEditorError(null);
    setDraftDoodleDriftPrompts((prev) => [
      ...prev.filter((item) => !isBlankDoodleDriftPromptDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkDifficulty]);

  const addBulkTopics = useCallback(() => {
    const fallbackCategory =
      bulkCategory.trim() || draftCategory.trim() || DEFAULT_DEBATE_CATEGORY;
    const parsed = parseBulkTopics(bulkText, fallbackCategory, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError("Paste at least one motion (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftDebate((prev) => [
      ...prev.filter((item) => !isBlankDebateDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkDifficulty, draftCategory]);

  const addBulkWords = useCallback(() => {
    const fallbackCategory = bulkCategory.trim() || draftCategory.trim() || "Custom";
    const parsed = parseBulkWords(bulkText, fallbackCategory, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError("Paste at least one word (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftImposter((prev) => [
      ...prev.filter((item) => !isBlankImposterDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkDifficulty, draftCategory]);

  const addBulkPrompts = useCallback(() => {
    const fallbackCategory = bulkCategory.trim() || draftCategory.trim() || "General";
    const parsed = parseBulkPrompts(bulkText, fallbackCategory, bulkDifficulty);
    if (parsed.length === 0) {
      setEditorError("Paste at least one prompt (one per line) before adding.");
      return;
    }
    setEditorError(null);
    setDraftCharades((prev) => [
      ...prev.filter((item) => !isBlankCharadesDraft(item)),
      ...parsed,
    ]);
    setBulkText("");
  }, [bulkText, bulkCategory, bulkDifficulty, draftCategory]);

  /* ---------------------------------------------------------------- */
  /* Lifecycle                                                         */
  /* ---------------------------------------------------------------- */

  const startNewPack = useCallback(
    (gameId: WorkshopGameId) => {
      const meta = GAME_META[gameId];
      setDraftId(null);
      setDraftTitle("");
      setDraftDescription("");
      setDraftCategory(meta.defaultCategory);
      setDraftTrivia(gameId === "trivia" ? [createBlankTrivia()] : []);
      setDraftCharades(gameId === "charades" ? [createBlankCharades(meta.defaultCategory)] : []);
      setDraftImposter(gameId === "imposter" ? [createBlankImposter(meta.defaultCategory)] : []);
      setDraftDebate(gameId === "debate" ? [createBlankDebate(meta.defaultCategory)] : []);
      setDraftNpat(gameId === "npat" ? [createBlankNpat()] : []);
      setDraftTaboo(gameId === "taboo" ? [createBlankTaboo(meta.defaultCategory)] : []);
      setDraftNaWho(gameId === "nawho" ? [createBlankNaWho(meta.defaultCategory)] : []);
      setDraftBanter(gameId === "banter" ? [createBlankBanter(meta.defaultCategory)] : []);
      setDraftDoOrDrink(gameId === "doordrink" ? [createBlankDoOrDrink(meta.defaultCategory)] : []);
      setDraftWavelength(
        gameId === "wavelength" ? [createBlankSpectrum(meta.defaultCategory)] : [],
      );
      setDraftWordShake(
        gameId === "wordshake" ? [createBlankWordShake(meta.defaultCategory)] : [],
      );
      setDraftRiddles(gameId === "riddles" ? [createBlankRiddle(meta.defaultCategory)] : []);
      setDraftLastPeekArenas(gameId === "lastpeek" ? [createBlankLastPeekArena()] : []);
      setDraftDoodleDriftPrompts(
        gameId === "doodledrift" ? [createBlankDoodleDriftPrompt()] : [],
      );
      setBulkText("");
      setBulkCategory("");
      setBulkDifficulty("medium");
      setBulkSpice("chaos");
      setBulkRoundType("standard");
      setEditorError(null);
    },
    [],
  );

  const loadFromPack = useCallback((pack: ContentPackFull, duplicate: boolean) => {
    const drafts = convertPackItems(pack, duplicate);
    setDraftId(duplicate ? null : pack.id);
    setDraftTitle(duplicate ? pack.title + " (Custom)" : pack.title);
    setDraftDescription(pack.description);
    setDraftCategory(pack.category);
    setDraftTrivia(drafts.trivia);
    setDraftCharades(drafts.charades);
    setDraftImposter(drafts.imposter);
    setDraftDebate(drafts.debate);
    setDraftNpat(drafts.npat);
    setDraftTaboo(drafts.taboo);
    setDraftNaWho(drafts.nawho);
    setDraftBanter(drafts.banter);
    setDraftDoOrDrink(drafts.doordrink);
    setDraftWavelength(drafts.wavelength);
    setDraftWordShake(drafts.wordshake);
    setDraftRiddles(drafts.riddles);
    setDraftLastPeekArenas(drafts.lastpeek);
    setDraftDoodleDriftPrompts(drafts.doodledrift);
    setBulkText("");
    setBulkDifficulty("medium");
    setBulkSpice("chaos");
    setBulkRoundType("standard");
    setEditorError(null);
  }, []);

  const buildSavePayload = useCallback(
    (gameId: WorkshopGameId): BuildSaveResult => {
      const category = draftCategory;
      switch (gameId) {
        case "trivia":
          if (draftTrivia.length === 0) {
            return { ok: false, error: "Add at least one trivia question to the pack." };
          }
          return collectItems(
            draftTrivia,
            (draft, index) => triviaDraftToPayload(draft, index),
            category.trim() || DEFAULT_TRIVIA_SUBCATEGORY,
          );
        case "charades":
          if (draftCharades.length === 0) {
            return { ok: false, error: "Add at least one charades prompt to the deck." };
          }
          return collectItems(
            draftCharades,
            (draft, index) => charadesDraftToPayload(draft, index, category),
            category.trim() || "General",
          );
        case "imposter":
          if (draftImposter.length === 0) {
            return { ok: false, error: "Add at least one word to the Imposter deck." };
          }
          return collectItems(
            draftImposter,
            (draft, index) => imposterDraftToPayload(draft, index, category),
            category.trim() || "Custom",
          );
        case "debate":
          if (draftDebate.length === 0) {
            return { ok: false, error: "Add at least one debate motion to the pack." };
          }
          return collectItems(
            draftDebate,
            (draft, index) => debateDraftToPayload(draft, index, category),
            category.trim() || DEFAULT_DEBATE_CATEGORY,
          );
        case "npat":
          if (draftNpat.length === 0) {
            return { ok: false, error: "Add at least one NPAT category to the pack." };
          }
          return collectItems(
            draftNpat,
            (draft, index) => npatDraftToPayload(draft, index),
            category.trim() || GAME_META.npat.defaultCategory,
          );
        case "taboo":
          if (draftTaboo.length === 0) {
            return { ok: false, error: "Add at least one Taboo card to the deck." };
          }
          return collectItems(
            draftTaboo,
            (draft, index) => tabooDraftToPayload(draft, index, category),
            category.trim() || GAME_META.taboo.defaultCategory,
          );
        case "nawho":
          if (draftNaWho.length === 0) {
            return {
              ok: false,
              error: "Add at least one Most Likely To… prompt to the pack.",
            };
          }
          return collectItems(
            draftNaWho,
            (draft, index) => naWhoDraftToPayload(draft, index, category),
            category.trim() || GAME_META.nawho.defaultCategory,
          );
        case "banter":
          if (draftBanter.length === 0) {
            return { ok: false, error: "Add at least one Banter prompt to the pack." };
          }
          return collectItems(
            draftBanter,
            (draft, index) => banterDraftToPayload(draft, index, category),
            category.trim() || GAME_META.banter.defaultCategory,
          );
        case "doordrink":
          if (draftDoOrDrink.length === 0) {
            return { ok: false, error: "Add at least one Do or Drink card to the deck." };
          }
          return collectItems(
            draftDoOrDrink,
            (draft, index) => doOrDrinkDraftToPayload(draft, index, category),
            category.trim() || GAME_META.doordrink.defaultCategory,
          );
        case "wavelength":
          if (draftWavelength.length === 0) {
            return { ok: false, error: "Add at least one spectrum to the deck." };
          }
          return collectItems(
            draftWavelength,
            (draft, index) => wavelengthDraftToPayload(draft, index, category),
            category.trim() || GAME_META.wavelength.defaultCategory,
          );
        case "wordshake":
          if (draftWordShake.length === 0) {
            return { ok: false, error: "Add at least one bonus word to the pack." };
          }
          return collectItems(
            draftWordShake,
            (draft, index) => wordshakeDraftToPayload(draft, index, category),
            category.trim() || GAME_META.wordshake.defaultCategory,
          );
        case "riddles":
          if (draftRiddles.length === 0) {
            return { ok: false, error: "Add at least one riddle to the pack." };
          }
          return collectItems(
            draftRiddles,
            (draft, index) => riddleDraftToPayload(draft, index, category),
            category.trim() || GAME_META.riddles.defaultCategory,
          );
        case "lastpeek":
          if (draftLastPeekArenas.length === 0) {
            return { ok: false, error: "Add at least one arena to the pack." };
          }
          return collectItems(
            draftLastPeekArenas,
            (draft, index) => lastpeekArenaDraftToPayload(draft, index),
            category.trim() || GAME_META.lastpeek.defaultCategory,
          );
        case "doodledrift":
          if (draftDoodleDriftPrompts.length === 0) {
            return { ok: false, error: "Add at least one Doodle Drift prompt to the pack." };
          }
          return collectItems(
            draftDoodleDriftPrompts,
            (draft, index) => doodleDriftPromptDraftToPayload(draft, index),
            category.trim() || GAME_META.doodledrift.defaultCategory,
          );
      }
    },
    [
      draftCategory,
      draftTrivia,
      draftCharades,
      draftImposter,
      draftDebate,
      draftNpat,
      draftTaboo,
      draftNaWho,
      draftBanter,
      draftDoOrDrink,
      draftWavelength,
      draftWordShake,
      draftRiddles,
      draftLastPeekArenas,
      draftDoodleDriftPrompts,
    ],
  );

  return {
    draftId,
    draftTitle,
    setDraftTitle,
    draftDescription,
    setDraftDescription,
    draftCategory,
    setDraftCategory,
    draftTrivia,
    draftCharades,
    draftImposter,
    draftDebate,
    draftNpat,
    draftTaboo,
    draftNaWho,
    draftBanter,
    draftDoOrDrink,
    draftWavelength,
    draftWordShake,
    draftRiddles,
    draftLastPeekArenas,
    draftDoodleDriftPrompts,
    bulkText,
    setBulkText,
    bulkCategory,
    setBulkCategory,
    bulkDifficulty,
    setBulkDifficulty,
    bulkSpice,
    setBulkSpice,
    bulkRoundType,
    setBulkRoundType,
    bulkDoOrDrinkType,
    setBulkDoOrDrinkType,
    bulkDoOrDrinkShots,
    setBulkDoOrDrinkShots,
    saving,
    setSaving,
    editorError,
    setEditorError,
    updateTriviaItem,
    removeTriviaItem,
    addTriviaItem,
    updateCharadesItem,
    removeCharadesItem,
    addCharadesItem,
    updateImposterItem,
    removeImposterItem,
    addImposterItem,
    updateDebateItem,
    removeDebateItem,
    addDebateItem,
    updateNpatItem,
    removeNpatItem,
    addNpatItem,
    updateTabooItem,
    removeTabooItem,
    addTabooItem,
    updateNaWhoItem,
    removeNaWhoItem,
    addNaWhoItem,
    updateBanterItem,
    removeBanterItem,
    addBanterItem,
    updateDoOrDrinkItem,
    removeDoOrDrinkItem,
    addDoOrDrinkItem,
    updateWavelengthItem,
    removeWavelengthItem,
    addWavelengthItem,
    updateWordShakeItem,
    removeWordShakeItem,
    addWordShakeItem,
    updateRiddleItem,
    removeRiddleItem,
    addRiddleItem,
    updateLastPeekArenaItem,
    removeLastPeekArenaItem,
    addLastPeekArenaItem,
    updateDoodleDriftPromptItem,
    removeDoodleDriftPromptItem,
    addDoodleDriftPromptItem,
    addBulkNpat,
    addBulkTaboo,
    addBulkNaWho,
    addBulkBanter,
    addBulkDoOrDrink,
    addBulkSpectra,
    addBulkWordShake,
    addBulkRiddles,
    addBulkLastPeekArenas,
    addBulkDoodleDriftPrompts,
    addBulkTopics,
    addBulkWords,
    addBulkPrompts,
    startNewPack,
    loadFromPack,
    buildSavePayload,
  };
}
