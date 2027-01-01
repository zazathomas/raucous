import type {
  BanterPrompt,
  BanterRoundType,
  CharadesPrompt,
  ContentPackFull,
  DebateTopic,
  Difficulty,
  DoOrDrinkCard,
  DoOrDrinkCardType,
  DoodleDriftPromptItem,
  DoOrDrinkSpice,
  ImposterWord,
  LastPeekArenaItem,
  LastPeekPaletteKey,
  NaWhoPrompt,
  NaWhoSpice,
  NpatCategory,
  RiddleItem,
  TabooCard,
  TriviaQuestion,
  TriviaQuestionType,
  WavelengthSpectrum,
  WordShakeWord,
} from "@raucous/shared";

/* -------------------------------------------------------------------------- */
/* Draft types                                                                */
/* -------------------------------------------------------------------------- */
export interface TriviaDraft {
  id: string;
  type: TriviaQuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctBool: boolean;
  acceptedText: string;
  explanation: string;
  category: string;
  difficulty: Difficulty;
}

export interface CharadesDraft {
  id: string;
  text: string;
  category: string;
  difficulty: Difficulty;
  hint: string;
}

export interface ImposterDraft {
  id: string;
  word: string;
  category: string;
  difficulty: Difficulty;
  hint: string;
}

export interface DebateDraft {
  id: string;
  motion: string;
  category: string;
  difficulty: Difficulty;
  context: string;
}

export interface NpatDraft {
  id: string;
  label: string;
  placeholder: string;
  hint: string;
}

export interface TabooDraft {
  id: string;
  word: string;
  forbiddenText: string;
  category: string;
  difficulty: Difficulty;
}

export interface NaWhoDraft {
  id: string;
  prompt: string;
  category: string;
  spice: NaWhoSpice;
}

export interface BanterDraft {
  id: string;
  prompt: string;
  category: string;
  roundType: BanterRoundType;
}

export interface DoOrDrinkDraft {
  id: string;
  type: DoOrDrinkCardType;
  prompt: string;
  shots: 1 | 2 | 3;
  category: string;
  spice: DoOrDrinkSpice;
  altNonAlcohol: string;
}

export interface SpectrumDraft {
  id: string;
  leftLabel: string;
  rightLabel: string;
  category: string;
  difficulty: Difficulty;
  hint: string;
}

export interface WordShakeDraft {
  id: string;
  word: string;
  category: string;
  hint: string;
}

export interface RiddleDraft {
  id: string;
  riddle: string;
  answer: string;
  aliasesText: string;
  hint: string;
  explanation: string;
  category: string;
  difficulty: Difficulty;
}

export interface LastPeekArenaDraft {
  id: string;
  name: string;
  location: string;
  flavor: string;
  windowLabels: [string, string, string];
  paletteKey: LastPeekPaletteKey;
}

export interface DoodleDriftPromptDraft {
  id: string;
  prompt: string;
  /** 2–4 plausible decoy prompts; the editor defaults to 3 slots. */
  decoys: string[];
  difficulty: Difficulty;
  tag: string;
}

export type WorkshopGameId =
  | "trivia"
  | "charades"
  | "imposter"
  | "debate"
  | "npat"
  | "taboo"
  | "nawho"
  | "banter"
  | "doordrink"
  | "wavelength"
  | "wordshake"
  | "riddles"
  | "lastpeek"
  | "doodledrift";


let idCounter = 0;

export function makeId(prefix: string): string {
  idCounter += 1;
  return (
    prefix +
    "-" +
    Date.now().toString(36) +
    "-" +
    idCounter.toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 6)
  );
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function parseDifficulty(value: unknown): Difficulty {
  if (value === "easy" || value === "medium" || value === "hard") return value;
  return "medium";
}

export function parseSpice(value: unknown): NaWhoSpice {
  if (value === "chill" || value === "chaos" || value === "spicy") return value;
  return "chaos";
}

export function parseRoundType(value: unknown): BanterRoundType {
  if (value === "standard" || value === "final") return value;
  return "standard";
}

export function parseDoOrDrinkType(value: unknown): DoOrDrinkCardType {
  if (value === "table" || value === "solo") return value;
  return "solo";
}

export function parseDoOrDrinkShots(value: unknown): 1 | 2 | 3 {
  if (value === 2 || value === "2") return 2;
  if (value === 3 || value === "3") return 3;
  return 1;
}

export function parseLastPeekPalette(value: unknown): LastPeekPaletteKey {
  if (
    value === "rooftop" ||
    value === "courtyard" ||
    value === "arcade" ||
    value === "harbor" ||
    value === "neon" ||
    value === "market"
  ) {
    return value;
  }
  return "rooftop";
}

export const LASTPEEK_DEFAULT_WINDOW_LABELS: [string, string, string] = [
  "Left",
  "Center",
  "Right",
];

export function parseForbiddenInput(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  if (typeof value === "string") {
    return parseCommaOrLineList(value);
  }
  return [];
}

export function validateTabooForbidden(word: string, forbidden: string[]): string | null {
  if (forbidden.length < 3) {
    return "needs at least 3 forbidden words (currently " + forbidden.length + ")";
  }
  if (forbidden.length > 6) {
    return "can have at most 6 forbidden words (currently " + forbidden.length + ")";
  }
  const target = word.trim().toLowerCase();
  const seen = new Set<string>();
  for (const raw of forbidden) {
    const key = raw.toLowerCase();
    if (key === target) return "cannot list the secret word as forbidden";
    if (seen.has(key)) return 'repeats forbidden word "' + raw + '"';
    seen.add(key);
  }
  return null;
}

export function parseAcceptedText(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,\n]/)) {
    const trimmed = part.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/** One answer per line so commas inside an answer ("Washington, D.C.") survive round-trips. */
export function parseAcceptedLines(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/\r?\n/)) {
    const trimmed = part.trim();
    if (trimmed.length === 0) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Newline-serialized entries stay line-based (preserving commas inside an
 * entry); legacy single-line strings still accept comma separation.
 */
export function parseCommaOrLineList(text: string): string[] {
  if (/[\r\n]/.test(text)) return parseAcceptedLines(text);
  return parseAcceptedText(text);
}

export function createBlankTrivia(): TriviaDraft {
  return {
    id: makeId("q"),
    type: "multiple_choice",
    prompt: "",
    options: ["", "", "", ""],
    correctIndex: 0,
    correctBool: true,
    acceptedText: "",
    explanation: "",
    category: "",
    difficulty: "medium",
  };
}

export function createBlankCharades(category = ""): CharadesDraft {
  return {
    id: makeId("p"),
    text: "",
    category,
    difficulty: "medium",
    hint: "",
  };
}

export function createBlankImposter(category = "Custom"): ImposterDraft {
  return {
    id: makeId("w"),
    word: "",
    category,
    difficulty: "medium",
    hint: "",
  };
}

export function createBlankDebate(category = "Hot Takes"): DebateDraft {
  return {
    id: makeId("t"),
    motion: "",
    category,
    difficulty: "medium",
    context: "",
  };
}

export function createBlankNpat(): NpatDraft {
  return {
    id: makeId("c"),
    label: "",
    placeholder: "",
    hint: "",
  };
}

export function createBlankTaboo(category = "Naija Classics"): TabooDraft {
  return {
    id: makeId("w"),
    word: "",
    forbiddenText: "",
    category,
    difficulty: "medium",
  };
}

export function createBlankNaWho(category = "Everyday & Relatable"): NaWhoDraft {
  return {
    id: makeId("p"),
    prompt: "",
    category,
    spice: "chaos",
  };
}

export function createBlankBanter(category = "Lagos Life"): BanterDraft {
  return {
    id: makeId("p"),
    prompt: "",
    category,
    roundType: "standard",
  };
}

export function createBlankDoOrDrink(category = "Naija Edition"): DoOrDrinkDraft {
  return {
    id: makeId("d"),
    type: "solo",
    prompt: "",
    shots: 1,
    category,
    spice: "chaos",
    altNonAlcohol: "",
  };
}

export function createBlankSpectrum(category = "Naija Edition"): SpectrumDraft {
  return {
    id: makeId("s"),
    leftLabel: "",
    rightLabel: "",
    category,
    difficulty: "medium",
    hint: "",
  };
}

export function createBlankWordShake(category = "Bonus Word"): WordShakeDraft {
  return {
    id: makeId("ws"),
    word: "",
    category,
    hint: "",
  };
}

export function createBlankRiddle(category = "Classic"): RiddleDraft {
  return {
    id: makeId("rd"),
    riddle: "",
    answer: "",
    aliasesText: "",
    hint: "",
    explanation: "",
    category,
    difficulty: "medium",
  };
}

export function createBlankLastPeekArena(name = ""): LastPeekArenaDraft {
  return {
    id: makeId("lp"),
    name,
    location: "",
    flavor: "",
    windowLabels: ["Left", "Center", "Right"],
    paletteKey: "rooftop",
  };
}

export function createBlankDoodleDriftPrompt(prompt = ""): DoodleDriftPromptDraft {
  return {
    id: makeId("dd"),
    prompt,
    decoys: ["", "", ""],
    difficulty: "medium",
    tag: "",
  };
}

/* -------------------------------------------------------------------------- */
/* Pristine blank-draft checks (used to prune starter rows before bulk paste) */
/* -------------------------------------------------------------------------- */

export function isBlankCharadesDraft(draft: CharadesDraft): boolean {
  return draft.text.trim().length === 0 && draft.hint.trim().length === 0;
}

export function isBlankImposterDraft(draft: ImposterDraft): boolean {
  return draft.word.trim().length === 0 && draft.hint.trim().length === 0;
}

export function isBlankDebateDraft(draft: DebateDraft): boolean {
  return draft.motion.trim().length === 0 && draft.context.trim().length === 0;
}

export function isBlankNpatDraft(draft: NpatDraft): boolean {
  return (
    draft.label.trim().length === 0 &&
    draft.placeholder.trim().length === 0 &&
    draft.hint.trim().length === 0
  );
}

export function isBlankTabooDraft(draft: TabooDraft): boolean {
  return draft.word.trim().length === 0 && draft.forbiddenText.trim().length === 0;
}

export function isBlankNaWhoDraft(draft: NaWhoDraft): boolean {
  return draft.prompt.trim().length === 0;
}

export function isBlankBanterDraft(draft: BanterDraft): boolean {
  return draft.prompt.trim().length === 0;
}

export function isBlankDoOrDrinkDraft(draft: DoOrDrinkDraft): boolean {
  return draft.prompt.trim().length === 0 && draft.altNonAlcohol.trim().length === 0;
}

export function isBlankSpectrumDraft(draft: SpectrumDraft): boolean {
  return (
    draft.leftLabel.trim().length === 0 &&
    draft.rightLabel.trim().length === 0 &&
    draft.hint.trim().length === 0
  );
}

export function isBlankWordShakeDraft(draft: WordShakeDraft): boolean {
  return draft.word.trim().length === 0 && draft.hint.trim().length === 0;
}

export function isBlankRiddleDraft(draft: RiddleDraft): boolean {
  return (
    draft.riddle.trim().length === 0 &&
    draft.answer.trim().length === 0 &&
    draft.aliasesText.trim().length === 0 &&
    draft.hint.trim().length === 0 &&
    draft.explanation.trim().length === 0
  );
}

export function isBlankLastPeekArenaDraft(draft: LastPeekArenaDraft): boolean {
  return (
    draft.name.trim().length === 0 &&
    draft.location.trim().length === 0 &&
    draft.flavor.trim().length === 0
  );
}

export function isBlankDoodleDriftPromptDraft(draft: DoodleDriftPromptDraft): boolean {
  return (
    draft.prompt.trim().length === 0 &&
    draft.decoys.every((decoy) => decoy.trim().length === 0) &&
    draft.tag.trim().length === 0
  );
}

export function toTriviaDraft(raw: unknown): TriviaDraft {
  const rec = isRecord(raw) ? raw : {};
  const rawType = rec.type;
  const type: TriviaQuestionType =
    rawType === "true_false" || rawType === "open_text" || rawType === "multiple_choice"
      ? rawType
      : "multiple_choice";
  const rawOptions = Array.isArray(rec.options)
    ? rec.options.filter((option): option is string => typeof option === "string")
    : [];
  const options =
    rawOptions.length >= 2
      ? rawOptions.slice(0, 8)
      : [0, 1, 2, 3].map((index) => rawOptions[index] ?? "");
  const accepted = Array.isArray(rec.acceptedAnswers)
    ? rec.acceptedAnswers.filter((answer): answer is string => typeof answer === "string")
    : [];
  const rawIndex = rec.correctIndex;
  const maxIndex = Math.max(0, options.length - 1);
  const correctIndex =
    typeof rawIndex === "number" && Number.isFinite(rawIndex)
      ? Math.min(Math.max(0, Math.floor(rawIndex)), maxIndex)
      : 0;

  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("q"),
    type,
    prompt: typeof rec.prompt === "string" ? rec.prompt : "",
    options,
    correctIndex,
    correctBool: typeof rec.correctBool === "boolean" ? rec.correctBool : true,
    acceptedText: accepted.join("\n"),
    explanation: typeof rec.explanation === "string" ? rec.explanation : "",
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
  };
}

export function toCharadesDraft(raw: unknown): CharadesDraft {
  const rec = isRecord(raw) ? raw : {};
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("p"),
    text: typeof rec.text === "string" ? rec.text : "",
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
    hint: typeof rec.hint === "string" ? rec.hint : "",
  };
}

export function toImposterDraft(raw: unknown): ImposterDraft {
  const rec = isRecord(raw) ? raw : {};
  const word =
    typeof rec.word === "string"
      ? rec.word
      : typeof rec.text === "string"
        ? rec.text
        : "";
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("w"),
    word,
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
    hint: typeof rec.hint === "string" ? rec.hint : "",
  };
}

export function toDebateDraft(raw: unknown): DebateDraft {
  const rec = isRecord(raw) ? raw : {};
  const motion =
    typeof rec.motion === "string"
      ? rec.motion
      : typeof rec.text === "string"
        ? rec.text
        : "";
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("t"),
    motion,
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
    context: typeof rec.context === "string" ? rec.context : "",
  };
}

export function toNpatDraft(raw: unknown): NpatDraft {
  const rec = isRecord(raw) ? raw : {};
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("c"),
    label:
      typeof rec.label === "string"
        ? rec.label
        : typeof rec.name === "string"
          ? rec.name
          : "",
    placeholder: typeof rec.placeholder === "string" ? rec.placeholder : "",
    hint: typeof rec.hint === "string" ? rec.hint : "",
  };
}

export function toTabooDraft(raw: unknown): TabooDraft {
  const rec = isRecord(raw) ? raw : {};
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("w"),
    word: typeof rec.word === "string" ? rec.word : "",
    forbiddenText: parseForbiddenInput(rec.forbidden).join("\n"),
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
  };
}

export function toNaWhoDraft(raw: unknown): NaWhoDraft {
  const rec = isRecord(raw) ? raw : {};
  const prompt =
    typeof rec.prompt === "string"
      ? rec.prompt
      : typeof rec.text === "string"
        ? rec.text
        : "";
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("p"),
    prompt,
    category: typeof rec.category === "string" ? rec.category : "",
    spice: parseSpice(rec.spice),
  };
}

export function toBanterDraft(raw: unknown): BanterDraft {
  const rec = isRecord(raw) ? raw : {};
  const prompt =
    typeof rec.prompt === "string"
      ? rec.prompt
      : typeof rec.text === "string"
        ? rec.text
        : "";
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("p"),
    prompt,
    category: typeof rec.category === "string" ? rec.category : "",
    roundType: parseRoundType(rec.roundType),
  };
}

export function toDoOrDrinkDraft(raw: unknown): DoOrDrinkDraft {
  const rec = isRecord(raw) ? raw : {};
  const prompt =
    typeof rec.prompt === "string"
      ? rec.prompt
      : typeof rec.text === "string"
        ? rec.text
        : "";
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("d"),
    type: parseDoOrDrinkType(rec.type),
    prompt,
    shots: parseDoOrDrinkShots(rec.shots),
    category: typeof rec.category === "string" ? rec.category : "",
    spice: parseSpice(rec.spice),
    altNonAlcohol: typeof rec.altNonAlcohol === "string" ? rec.altNonAlcohol : "",
  };
}

export function toWavelengthSpectrumDraft(raw: unknown): SpectrumDraft {
  const rec = isRecord(raw) ? raw : {};
  const leftLabel =
    typeof rec.leftLabel === "string"
      ? rec.leftLabel
      : typeof rec.left === "string"
        ? rec.left
        : "";
  const rightLabel =
    typeof rec.rightLabel === "string"
      ? rec.rightLabel
      : typeof rec.right === "string"
        ? rec.right
        : "";
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("s"),
    leftLabel,
    rightLabel,
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
    hint: typeof rec.hint === "string" ? rec.hint : "",
  };
}

export function toWordShakeDraft(raw: unknown): WordShakeDraft {
  const rec = isRecord(raw) ? raw : {};
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("ws"),
    word: typeof rec.word === "string" ? rec.word : "",
    category: typeof rec.category === "string" ? rec.category : "",
    hint: typeof rec.hint === "string" ? rec.hint : "",
  };
}

export function toRiddleDraft(raw: unknown): RiddleDraft {
  const rec = isRecord(raw) ? raw : {};
  const riddle =
    typeof rec.riddle === "string"
      ? rec.riddle
      : typeof rec.prompt === "string"
        ? rec.prompt
        : typeof rec.text === "string"
          ? rec.text
          : "";
  const answer = typeof rec.answer === "string" ? rec.answer : "";
  const aliases = Array.isArray(rec.aliases)
    ? rec.aliases.filter((alias): alias is string => typeof alias === "string")
    : typeof rec.aliasesText === "string"
      ? parseCommaOrLineList(rec.aliasesText)
      : typeof rec.aliases === "string"
        ? parseCommaOrLineList(rec.aliases)
        : [];
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("rd"),
    riddle,
    answer,
    aliasesText: aliases.join("\n"),
    hint: typeof rec.hint === "string" ? rec.hint : "",
    explanation: typeof rec.explanation === "string" ? rec.explanation : "",
    category: typeof rec.category === "string" ? rec.category : "",
    difficulty: parseDifficulty(rec.difficulty),
  };
}

export function toLastPeekArenaDraft(raw: unknown): LastPeekArenaDraft {
  const rec = isRecord(raw) ? raw : {};
  const rawLabels = Array.isArray(rec.windowLabels)
    ? rec.windowLabels.filter((label): label is string => typeof label === "string")
    : typeof rec.windowLabels === "string"
      ? rec.windowLabels.split(",")
      : [];
  const windowLabels: [string, string, string] = [
    (rawLabels[0] ?? "").trim() || "Left",
    (rawLabels[1] ?? "").trim() || "Center",
    (rawLabels[2] ?? "").trim() || "Right",
  ];
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("lp"),
    name: typeof rec.name === "string" ? rec.name : "",
    location: typeof rec.location === "string" ? rec.location : "",
    flavor: typeof rec.flavor === "string" ? rec.flavor : "",
    windowLabels,
    paletteKey: parseLastPeekPalette(rec.paletteKey),
  };
}

export function toDoodleDriftPromptDraft(raw: unknown): DoodleDriftPromptDraft {
  const rec = isRecord(raw) ? raw : {};
  const prompt =
    typeof rec.prompt === "string"
      ? rec.prompt
      : typeof rec.text === "string"
        ? rec.text
        : "";
  const rawDecoys = Array.isArray(rec.decoys)
    ? rec.decoys.filter((decoy): decoy is string => typeof decoy === "string")
    : typeof rec.decoys === "string"
      ? rec.decoys.split(/[,\n]/)
      : [];
  const decoys = rawDecoys
    .map((decoy) => decoy.trim())
    .filter((decoy) => decoy.length > 0)
    .slice(0, 4);
  while (decoys.length < 3) decoys.push("");
  return {
    id: typeof rec.id === "string" && rec.id.length > 0 ? rec.id : makeId("dd"),
    prompt,
    decoys,
    difficulty: parseDifficulty(rec.difficulty),
    tag: typeof rec.tag === "string" ? rec.tag : "",
  };
}

export type PayloadResult =
  | { ok: true; value: TriviaQuestion }
  | { ok: false; error: string };

export function triviaDraftToPayload(draft: TriviaDraft, index: number): PayloadResult {
  const prompt = draft.prompt.trim();
  if (!prompt) {
    return { ok: false, error: "Question " + (index + 1) + " needs a prompt." };
  }
  const payload: TriviaQuestion = {
    id: draft.id.length > 0 ? draft.id : makeId("q"),
    type: draft.type,
    prompt,
    difficulty: draft.difficulty,
  };
  const explanation = draft.explanation.trim();
  if (explanation) payload.explanation = explanation;
  const category = draft.category.trim();
  if (category) payload.category = category;

  if (draft.type === "multiple_choice") {
    const options = draft.options.map((option) => option.trim());
    if (options.length < 2 || options.length > 8) {
      return {
        ok: false,
        error: "Question " + (index + 1) + " needs between 2 and 8 answer options.",
      };
    }
    if (options.some((option) => option.length === 0)) {
      return {
        ok: false,
        error: "Question " + (index + 1) + " needs all answer options filled in.",
      };
    }
    payload.options = options;
    payload.correctIndex = Math.min(
      Math.max(0, Math.floor(draft.correctIndex)),
      options.length - 1,
    );
  } else if (draft.type === "true_false") {
    payload.correctBool = draft.correctBool;
  } else {
    const acceptedAnswers = parseAcceptedLines(draft.acceptedText);
    if (acceptedAnswers.length === 0) {
      return {
        ok: false,
        error: "Question " + (index + 1) + " needs at least one accepted answer.",
      };
    }
    payload.acceptedAnswers = acceptedAnswers;
  }
  return { ok: true, value: payload };
}

export type CharadesPayloadResult =
  | { ok: true; value: CharadesPrompt }
  | { ok: false; error: string };

export function charadesDraftToPayload(
  draft: CharadesDraft,
  index: number,
  fallbackCategory: string,
): CharadesPayloadResult {
  const text = draft.text.trim();
  if (!text) {
    return { ok: false, error: "Prompt " + (index + 1) + " needs some text to act out." };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "General";
  const payload: CharadesPrompt = {
    id: draft.id.length > 0 ? draft.id : makeId("p"),
    text,
    category,
    difficulty: draft.difficulty,
  };
  const hint = draft.hint.trim();
  if (hint) payload.hint = hint;
  return { ok: true, value: payload };
}

export type ImposterPayloadResult =
  | { ok: true; value: ImposterWord }
  | { ok: false; error: string };

export function imposterDraftToPayload(
  draft: ImposterDraft,
  index: number,
  fallbackCategory: string,
): ImposterPayloadResult {
  const word = draft.word.trim();
  if (!word) {
    return { ok: false, error: "Word " + (index + 1) + " needs a secret word." };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Custom";
  const payload: ImposterWord = {
    id: draft.id.length > 0 ? draft.id : makeId("w"),
    word,
    category,
    difficulty: draft.difficulty,
  };
  const hint = draft.hint.trim();
  if (hint) payload.hint = hint;
  return { ok: true, value: payload };
}

export type DebatePayloadResult =
  | { ok: true; value: DebateTopic }
  | { ok: false; error: string };

export function debateDraftToPayload(
  draft: DebateDraft,
  index: number,
  fallbackCategory: string,
): DebatePayloadResult {
  const motion = draft.motion.trim();
  if (!motion) {
    return { ok: false, error: "Topic " + (index + 1) + " needs a motion to debate." };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Hot Takes";
  const payload: DebateTopic = {
    id: draft.id.length > 0 ? draft.id : makeId("t"),
    motion,
    category,
    difficulty: draft.difficulty,
  };
  const context = draft.context.trim();
  if (context) payload.context = context;
  return { ok: true, value: payload };
}

export type NpatPayloadResult =
  | { ok: true; value: NpatCategory }
  | { ok: false; error: string };

export function npatDraftToPayload(draft: NpatDraft, index: number): NpatPayloadResult {
  const label = draft.label.trim();
  if (!label) {
    return { ok: false, error: "Column " + (index + 1) + " needs a label." };
  }
  const payload: NpatCategory = {
    id: draft.id.length > 0 ? draft.id : makeId("c"),
    label,
  };
  const placeholder = draft.placeholder.trim();
  if (placeholder) payload.placeholder = placeholder;
  const hint = draft.hint.trim();
  if (hint) payload.hint = hint;
  return { ok: true, value: payload };
}

export type TabooPayloadResult =
  | { ok: true; value: TabooCard }
  | { ok: false; error: string };

export function tabooDraftToPayload(
  draft: TabooDraft,
  index: number,
  fallbackCategory: string,
): TabooPayloadResult {
  const word = draft.word.trim();
  if (!word) {
    return { ok: false, error: "Card " + (index + 1) + " needs a secret word." };
  }
  const forbidden = parseAcceptedLines(draft.forbiddenText);
  const forbiddenError = validateTabooForbidden(word, forbidden);
  if (forbiddenError) {
    return {
      ok: false,
      error: "Card " + (index + 1) + ' ("' + word + '") ' + forbiddenError + ".",
    };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Naija Classics";
  const payload: TabooCard = {
    id: draft.id.length > 0 ? draft.id : makeId("w"),
    word,
    forbidden,
    category,
    difficulty: draft.difficulty,
  };
  return { ok: true, value: payload };
}

export type NaWhoPayloadResult =
  | { ok: true; value: NaWhoPrompt }
  | { ok: false; error: string };

export function naWhoDraftToPayload(
  draft: NaWhoDraft,
  index: number,
  fallbackCategory: string,
): NaWhoPayloadResult {
  const prompt = draft.prompt.trim();
  if (!prompt) {
    return { ok: false, error: "Prompt " + (index + 1) + " needs a “most likely to…” prompt." };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Everyday & Relatable";
  const payload: NaWhoPrompt = {
    id: draft.id.length > 0 ? draft.id : makeId("p"),
    prompt,
    category,
    spice: draft.spice,
  };
  return { ok: true, value: payload };
}

export type BanterPayloadResult =
  | { ok: true; value: BanterPrompt }
  | { ok: false; error: string };

export function banterDraftToPayload(
  draft: BanterDraft,
  index: number,
  fallbackCategory: string,
): BanterPayloadResult {
  const prompt = draft.prompt.trim();
  if (!prompt) {
    return { ok: false, error: "Prompt " + (index + 1) + " needs a caption or banter prompt." };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Lagos Life";
  const payload: BanterPrompt = {
    id: draft.id.length > 0 ? draft.id : makeId("p"),
    prompt,
    category,
    roundType: draft.roundType,
  };
  return { ok: true, value: payload };
}

export type DoOrDrinkPayloadResult =
  | { ok: true; value: DoOrDrinkCard }
  | { ok: false; error: string };

export function doOrDrinkDraftToPayload(
  draft: DoOrDrinkDraft,
  index: number,
  fallbackCategory: string,
): DoOrDrinkPayloadResult {
  const prompt = draft.prompt.trim();
  if (!prompt) {
    return { ok: false, error: "Card " + (index + 1) + " needs a dare or Take-a-Shot prompt." };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Naija Edition";
  const payload: DoOrDrinkCard = {
    id: draft.id.length > 0 ? draft.id : makeId("d"),
    type: draft.type,
    prompt,
    shots: draft.shots,
    category,
    spice: draft.spice,
  };
  const alt = draft.altNonAlcohol.trim();
  if (alt) payload.altNonAlcohol = alt;
  return { ok: true, value: payload };
}

export type WavelengthPayloadResult =
  | { ok: true; value: WavelengthSpectrum }
  | { ok: false; error: string };

export function wavelengthDraftToPayload(
  draft: SpectrumDraft,
  index: number,
  fallbackCategory: string,
): WavelengthPayloadResult {
  const leftLabel = draft.leftLabel.trim();
  const rightLabel = draft.rightLabel.trim();
  if (!leftLabel || !rightLabel) {
    return {
      ok: false,
      error: "Spectrum " + (index + 1) + " needs both a Left extreme and a Right extreme.",
    };
  }
  if (leftLabel.toLowerCase() === rightLabel.toLowerCase()) {
    return {
      ok: false,
      error: "Spectrum " + (index + 1) + " needs two different extremes.",
    };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Naija Edition";
  const payload: WavelengthSpectrum = {
    id: draft.id.length > 0 ? draft.id : makeId("s"),
    leftLabel,
    rightLabel,
    category,
    difficulty: draft.difficulty,
  };
  const hint = draft.hint.trim();
  if (hint) payload.hint = hint;
  return { ok: true, value: payload };
}

export type WordShakePayloadResult =
  | { ok: true; value: WordShakeWord }
  | { ok: false; error: string };

export type RiddlePayloadResult =
  | { ok: true; value: RiddleItem }
  | { ok: false; error: string };

export function riddleDraftToPayload(
  draft: RiddleDraft,
  index: number,
  fallbackCategory: string,
): RiddlePayloadResult {
  const riddle = draft.riddle.trim();
  if (riddle.length < 4) {
    return {
      ok: false,
      error: "Riddle " + (index + 1) + " needs at least 4 characters of riddle text.",
    };
  }
  const answer = draft.answer.trim();
  if (!answer) {
    return { ok: false, error: "Riddle " + (index + 1) + " needs an answer." };
  }
  const aliases = parseAcceptedLines(draft.aliasesText).slice(0, 12);
  const category = draft.category.trim() || fallbackCategory.trim() || "Classic";
  const payload: RiddleItem = {
    id: draft.id.length > 0 ? draft.id : makeId("rd"),
    riddle,
    answer,
    aliases,
    category,
    difficulty: draft.difficulty,
  };
  const hint = draft.hint.trim();
  if (hint) payload.hint = hint;
  const explanation = draft.explanation.trim();
  if (explanation) payload.explanation = explanation;
  return { ok: true, value: payload };
}

export type LastPeekPayloadResult =
  | { ok: true; value: LastPeekArenaItem }
  | { ok: false; error: string };

export function lastpeekArenaDraftToPayload(
  draft: LastPeekArenaDraft,
  index: number,
): LastPeekPayloadResult {
  const name = draft.name.trim();
  if (!name) {
    return { ok: false, error: "Arena " + (index + 1) + " needs a name." };
  }
  const location = draft.location.trim();
  if (!location) {
    return { ok: false, error: "Arena " + (index + 1) + ' ("' + name + '") needs a location.' };
  }
  const flavor = draft.flavor.trim();
  if (!flavor) {
    return { ok: false, error: "Arena " + (index + 1) + ' ("' + name + '") needs a flavor line.' };
  }
  const labels = [0, 1, 2].map((labelIndex) => (draft.windowLabels[labelIndex] ?? "").trim());
  if (labels.some((label) => label.length === 0)) {
    return {
      ok: false,
      error:
        "Arena " + (index + 1) + ' ("' + name + '") needs all three window labels (Left, Center, Right).',
    };
  }
  const payload: LastPeekArenaItem = {
    id: draft.id.length > 0 ? draft.id : makeId("lp"),
    name,
    location,
    flavor,
    windowLabels: [labels[0] ?? "", labels[1] ?? "", labels[2] ?? ""],
    paletteKey: draft.paletteKey,
  };
  return { ok: true, value: payload };
}

export type DoodleDriftPayloadResult =
  | { ok: true; value: DoodleDriftPromptItem }
  | { ok: false; error: string };

export function doodleDriftPromptDraftToPayload(
  draft: DoodleDriftPromptDraft,
  index: number,
): DoodleDriftPayloadResult {
  const prompt = draft.prompt.trim();
  if (prompt.length < 3) {
    return {
      ok: false,
      error: "Prompt " + (index + 1) + " needs at least 3 characters.",
    };
  }
  if (prompt.length > 120) {
    return {
      ok: false,
      error: "Prompt " + (index + 1) + " must be 120 characters or fewer.",
    };
  }
  const seen = new Set<string>([prompt.toLowerCase()]);
  const decoys: string[] = [];
  for (const raw of draft.decoys) {
    const decoy = raw.trim();
    if (!decoy) continue;
    if (decoy.length < 3) {
      return {
        ok: false,
        error:
          "Prompt " + (index + 1) + ' ("' + prompt + '") has a decoy shorter than 3 characters.',
      };
    }
    if (decoy.length > 120) {
      return {
        ok: false,
        error:
          "Prompt " + (index + 1) + ' ("' + prompt + '") has a decoy over 120 characters.',
      };
    }
    const key = decoy.toLowerCase();
    if (key === prompt.toLowerCase()) {
      return {
        ok: false,
        error:
          "Prompt " + (index + 1) + ' ("' + prompt + '") cannot list its own prompt as a decoy.',
      };
    }
    if (seen.has(key)) {
      return {
        ok: false,
        error:
          "Prompt " + (index + 1) + ' ("' + prompt + '") repeats decoy "' + decoy + '".',
      };
    }
    seen.add(key);
    decoys.push(decoy);
  }
  if (decoys.length < 2) {
    return {
      ok: false,
      error:
        "Prompt " + (index + 1) + ' ("' + prompt + '") needs at least 2 decoy prompts.',
    };
  }
  if (decoys.length > 4) {
    return {
      ok: false,
      error:
        "Prompt " + (index + 1) + ' ("' + prompt + '") can have at most 4 decoy prompts.',
    };
  }
  const tag = draft.tag.trim();
  if (tag.length > 32) {
    return {
      ok: false,
      error:
        "Prompt " + (index + 1) + ' ("' + prompt + '") tag must be 32 characters or fewer.',
    };
  }
  const payload: DoodleDriftPromptItem = {
    id: draft.id.length > 0 ? draft.id : makeId("dd"),
    prompt,
    decoys,
    difficulty: draft.difficulty,
  };
  if (tag) payload.tag = tag;
  return { ok: true, value: payload };
}

export function wordshakeDraftToPayload(
  draft: WordShakeDraft,
  index: number,
  fallbackCategory: string,
): WordShakePayloadResult {
  const word = draft.word.trim();
  if (!word) {
    return { ok: false, error: "Word " + (index + 1) + " needs a bonus word." };
  }
  if (!/^[A-Za-z]+$/.test(word) || word.length < 3 || word.length > 14) {
    return {
      ok: false,
      error:
        "Word " + (index + 1) + ' ("' + word + '") needs 3 to 14 letters (A–Z only).',
    };
  }
  const category = draft.category.trim() || fallbackCategory.trim() || "Bonus Word";
  const payload: WordShakeWord = {
    id: draft.id.length > 0 ? draft.id : makeId("ws"),
    word: word.toUpperCase(),
    category,
  };
  const hint = draft.hint.trim();
  if (hint) payload.hint = hint;
  return { ok: true, value: payload };
}

/* -------------------------------------------------------------------------- */
/* Pack -> drafts conversion (used when editing or duplicating a pack)        */
/* -------------------------------------------------------------------------- */

export interface ConvertedPackDrafts {
  trivia: TriviaDraft[];
  charades: CharadesDraft[];
  imposter: ImposterDraft[];
  debate: DebateDraft[];
  npat: NpatDraft[];
  taboo: TabooDraft[];
  nawho: NaWhoDraft[];
  banter: BanterDraft[];
  doordrink: DoOrDrinkDraft[];
  wavelength: SpectrumDraft[];
  wordshake: WordShakeDraft[];
  riddles: RiddleDraft[];
  lastpeek: LastPeekArenaDraft[];
  doodledrift: DoodleDriftPromptDraft[];
}

function emptyDrafts(): ConvertedPackDrafts {
  return {
    trivia: [],
    charades: [],
    imposter: [],
    debate: [],
    npat: [],
    taboo: [],
    nawho: [],
    banter: [],
    doordrink: [],
    wavelength: [],
    wordshake: [],
    riddles: [],
    lastpeek: [],
    doodledrift: [],
  };
}

/** Convert a fetched pack's items into editor drafts, regenerating ids when duplicating. */
export function convertPackItems(
  pack: ContentPackFull,
  duplicate: boolean,
): ConvertedPackDrafts {
  const drafts = emptyDrafts();
  const withIds = <T extends { id: string }>(items: T[], prefix: string): T[] =>
    duplicate ? items.map((item) => ({ ...item, id: makeId(prefix) })) : items;

  switch (pack.gameId) {
    case "trivia":
      drafts.trivia = withIds(pack.items.map(toTriviaDraft), "q");
      break;
    case "charades":
      drafts.charades = withIds(pack.items.map(toCharadesDraft), "p");
      break;
    case "imposter":
      drafts.imposter = withIds(pack.items.map(toImposterDraft), "w");
      break;
    case "debate":
      drafts.debate = withIds(pack.items.map(toDebateDraft), "t");
      break;
    case "npat":
      drafts.npat = withIds(pack.items.map(toNpatDraft), "c");
      break;
    case "taboo":
      drafts.taboo = withIds(pack.items.map(toTabooDraft), "w");
      break;
    case "nawho":
      drafts.nawho = withIds(pack.items.map(toNaWhoDraft), "p");
      break;
    case "banter":
      drafts.banter = withIds(pack.items.map(toBanterDraft), "p");
      break;
    case "doordrink":
      drafts.doordrink = withIds(pack.items.map(toDoOrDrinkDraft), "d");
      break;
    case "wavelength":
      drafts.wavelength = withIds(pack.items.map(toWavelengthSpectrumDraft), "s");
      break;
    case "wordshake":
      drafts.wordshake = withIds(pack.items.map(toWordShakeDraft), "ws");
      break;
    case "riddles":
      drafts.riddles = withIds(pack.items.map(toRiddleDraft), "rd");
      break;
    case "lastpeek":
      drafts.lastpeek = withIds(pack.items.map(toLastPeekArenaDraft), "lp");
      break;
    case "doodledrift":
      drafts.doodledrift = withIds(pack.items.map(toDoodleDriftPromptDraft), "dd");
      break;
  }
  return drafts;
}
