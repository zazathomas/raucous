import type {
  BanterPrompt,
  CharadesPrompt,
  DebateTopic,
  DoodleDriftPromptItem,
  DoOrDrinkCard,
  ImposterWord,
  LastPeekArenaItem,
  NaWhoPrompt,
  NpatCategory,
  RiddleItem,
  TabooCard,
  TriviaQuestion,
  TriviaQuestionType,
  WavelengthSpectrum,
  WordShakeWord,
} from "@raucous/shared";

import {
  isRecord,
  makeId,
  parseAcceptedLines,
  parseCommaOrLineList,
  parseDifficulty,
  parseDoOrDrinkShots,
  parseDoOrDrinkType,
  parseForbiddenInput,
  parseLastPeekPalette,
  parseRoundType,
  parseSpice,
  validateTabooForbidden,
} from "./types";

/* -------------------------------------------------------------------------- */
/* JSON import normalizers                                                    */
/* -------------------------------------------------------------------------- */

export function normalizeImposterImportItems(
  items: unknown[],
  fallbackCategory: string,
): ImposterWord[] {
  const out: ImposterWord[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const word = raw.trim();
      if (!word) continue;
      out.push({
        id: makeId("w"),
        word,
        category: fallbackCategory,
        difficulty: "medium",
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const word =
      typeof raw.word === "string"
        ? raw.word.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";
    if (!word) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const difficulty = parseDifficulty(raw.difficulty);
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("w");
    const entry: ImposterWord = { id, word, category, difficulty };
    if (hint) entry.hint = hint;
    out.push(entry);
  }
  return out;
}


export function normalizeCharadesImportItems(
  items: unknown[],
  fallbackCategory: string,
): CharadesPrompt[] {
  const fallback = fallbackCategory.trim() || "General";
  const out: CharadesPrompt[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const text = raw.trim();
      if (!text) continue;
      out.push({
        id: makeId("p"),
        text,
        category: fallback,
        difficulty: "medium",
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const text =
      typeof raw.text === "string"
        ? raw.text.trim()
        : typeof raw.prompt === "string"
          ? raw.prompt.trim()
          : "";
    if (!text) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallback;
    const difficulty = parseDifficulty(raw.difficulty);
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("p");
    const entry: CharadesPrompt = { id, text, category, difficulty };
    if (hint) entry.hint = hint;
    out.push(entry);
  }
  return out;
}

export function normalizeTriviaImportItems(
  items: unknown[],
  fallbackCategory: string,
): TriviaQuestion[] {
  const fallback = fallbackCategory.trim() || "General";
  const out: TriviaQuestion[] = [];
  for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
    const raw = items[itemIndex];
    if (!isRecord(raw)) continue;
    const prompt =
      typeof raw.prompt === "string"
        ? raw.prompt.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";
    if (!prompt) continue;
    const rawOptionEntries: string[] = [];
    const originalOptionIndexes: number[] = [];
    if (Array.isArray(raw.options)) {
      raw.options.forEach((option, originalIndex) => {
        if (typeof option !== "string") return;
        const trimmed = option.trim();
        if (trimmed.length === 0) return;
        originalOptionIndexes.push(originalIndex);
        rawOptionEntries.push(trimmed);
      });
    } else if (typeof raw.options === "string") {
      raw.options.split(/\r?\n/).forEach((line, originalIndex) => {
        const trimmed = line.trim();
        if (trimmed.length === 0) return;
        originalOptionIndexes.push(originalIndex);
        rawOptionEntries.push(trimmed);
      });
    }
    const rawOptions = rawOptionEntries;
    const rawAccepted = Array.isArray(raw.acceptedAnswers)
      ? raw.acceptedAnswers
          .filter((answer): answer is string => typeof answer === "string")
          .map((answer) => answer.trim())
          .filter((answer) => answer.length > 0)
      : typeof raw.acceptedAnswers === "string"
        ? parseAcceptedLines(raw.acceptedAnswers)
        : typeof raw.answer === "string" && raw.answer.trim().length > 0
          ? [raw.answer.trim()]
          : [];
    const rawType = raw.type;
    let type: TriviaQuestionType;
    if (
      rawType === "multiple_choice" ||
      rawType === "true_false" ||
      rawType === "open_text"
    ) {
      type = rawType;
    } else if (rawOptions.length >= 2) {
      type = "multiple_choice";
    } else if (typeof raw.correctBool === "boolean") {
      type = "true_false";
    } else if (rawAccepted.length > 0) {
      type = "open_text";
    } else {
      type = "multiple_choice";
    }
    if (type === "multiple_choice" && rawOptions.length < 2) continue;
    if (type === "open_text" && rawAccepted.length === 0) continue;

    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallback;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("q");
    const entry: TriviaQuestion = {
      id,
      type,
      prompt,
      difficulty: parseDifficulty(raw.difficulty),
      category,
    };
    const explanation =
      typeof raw.explanation === "string" ? raw.explanation.trim() : "";
    if (explanation) entry.explanation = explanation;
    if (
      typeof raw.pointsMultiplier === "number" &&
      Number.isFinite(raw.pointsMultiplier) &&
      raw.pointsMultiplier > 0
    ) {
      entry.pointsMultiplier = raw.pointsMultiplier;
    }
    if (type === "multiple_choice") {
      const options = rawOptionEntries.slice(0, 8);
      if (options.length < 2) continue;
      const originalToFinal = new Map<number, number>();
      originalOptionIndexes.slice(0, 8).forEach((originalIndex, finalIndex) => {
        originalToFinal.set(originalIndex, finalIndex);
      });
      const rawIndex = raw.correctIndex;
      let correctIndex = 0;
      if (typeof rawIndex === "number" && Number.isFinite(rawIndex)) {
        const originalIndex = Math.floor(rawIndex);
        const mappedIndex = originalToFinal.get(originalIndex);
        if (mappedIndex === undefined) {
          throw new Error(
            "Trivia item " +
              (itemIndex + 1) +
              ' ("' +
              prompt +
              '") has correctIndex ' +
              originalIndex +
              " pointing to a missing, empty, or truncated option.",
          );
        }
        correctIndex = mappedIndex;
      }
      entry.options = options;
      entry.correctIndex = correctIndex;
    } else if (type === "true_false") {
      entry.correctBool =
        typeof raw.correctBool === "boolean"
          ? raw.correctBool
          : typeof raw.answer === "string" && raw.answer.trim().toLowerCase() === "false"
            ? false
            : true;
    } else {
      entry.acceptedAnswers = rawAccepted;
    }
    out.push(entry);
  }
  return out;
}

export function normalizeDebateImportItems(items: unknown[], fallbackCategory: string): DebateTopic[] {
  const out: DebateTopic[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const motion = raw.trim();
      if (!motion) continue;
      out.push({
        id: makeId("t"),
        motion,
        category: fallbackCategory,
        difficulty: "medium",
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const motion =
      typeof raw.motion === "string"
        ? raw.motion.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";
    if (!motion) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const difficulty = parseDifficulty(raw.difficulty);
    const context = typeof raw.context === "string" ? raw.context.trim() : "";
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("t");
    const entry: DebateTopic = { id, motion, category, difficulty };
    if (context) entry.context = context;
    out.push(entry);
  }
  return out;
}


export function normalizeNpatImportItems(items: unknown[]): NpatCategory[] {
  const out: NpatCategory[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const label = raw.trim();
      if (!label) continue;
      out.push({ id: makeId("c"), label });
      continue;
    }
    if (!isRecord(raw)) continue;
    const label =
      typeof raw.label === "string"
        ? raw.label.trim()
        : typeof raw.name === "string"
          ? raw.name.trim()
          : typeof raw.text === "string"
            ? raw.text.trim()
            : "";
    if (!label) continue;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("c");
    const entry: NpatCategory = { id, label };
    const placeholder = typeof raw.placeholder === "string" ? raw.placeholder.trim() : "";
    if (placeholder) entry.placeholder = placeholder;
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    if (hint) entry.hint = hint;
    out.push(entry);
  }
  return out;
}

export type TabooImportResult =
  | { ok: true; items: TabooCard[] }
  | { ok: false; error: string };

export function normalizeTabooImportItems(
  items: unknown[],
  fallbackCategory: string,
): TabooImportResult {
  const out: TabooCard[] = [];
  for (let index = 0; index < items.length; index++) {
    const raw = items[index];
    if (typeof raw === "string") {
      return {
        ok: false,
        error:
          "Taboo card " + (index + 1) + " needs a word plus 3 to 6 forbidden words.",
      };
    }
    if (!isRecord(raw)) continue;
    const word = typeof raw.word === "string" ? raw.word.trim() : "";
    if (!word) continue;
    const forbidden = parseForbiddenInput(raw.forbidden);
    if (forbidden.length === 0) {
      return {
        ok: false,
        error:
          "Taboo card " + (index + 1) + ' ("' + word + '") needs a "forbidden" list of 3 to 6 words.',
      };
    }
    const forbiddenError = validateTabooForbidden(word, forbidden);
    if (forbiddenError) {
      return {
        ok: false,
        error: "Taboo card " + (index + 1) + ' ("' + word + '") ' + forbiddenError + ".",
      };
    }
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const difficulty = parseDifficulty(raw.difficulty);
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("w");
    out.push({ id, word, forbidden, category, difficulty });
  }
  return { ok: true, items: out };
}

export function normalizeNaWhoImportItems(
  items: unknown[],
  fallbackCategory: string,
): NaWhoPrompt[] {
  const out: NaWhoPrompt[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const prompt = raw.trim();
      if (!prompt) continue;
      out.push({
        id: makeId("p"),
        prompt,
        category: fallbackCategory,
        spice: "chaos",
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const prompt =
      typeof raw.prompt === "string"
        ? raw.prompt.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";
    if (!prompt) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const spice = parseSpice(raw.spice);
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("p");
    out.push({ id, prompt, category, spice });
  }
  return out;
}

export function normalizeBanterImportItems(
  items: unknown[],
  fallbackCategory: string,
): BanterPrompt[] {
  const out: BanterPrompt[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const prompt = raw.trim();
      if (!prompt) continue;
      out.push({
        id: makeId("p"),
        prompt,
        category: fallbackCategory,
        roundType: "standard",
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const prompt =
      typeof raw.prompt === "string"
        ? raw.prompt.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";
    if (!prompt) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const roundType = parseRoundType(raw.roundType);
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("p");
    out.push({ id, prompt, category, roundType });
  }
  return out;
}

export function normalizeDoOrDrinkImportItems(
  items: unknown[],
  fallbackCategory: string,
): DoOrDrinkCard[] {
  const out: DoOrDrinkCard[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const prompt = raw.trim();
      if (!prompt) continue;
      out.push({
        id: makeId("d"),
        type: "solo",
        prompt,
        shots: 1,
        category: fallbackCategory,
        spice: "chaos",
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const prompt =
      typeof raw.prompt === "string"
        ? raw.prompt.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "";
    if (!prompt) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("d");
    const alt = typeof raw.altNonAlcohol === "string" ? raw.altNonAlcohol.trim() : "";
    out.push({
      id,
      type: parseDoOrDrinkType(raw.type),
      prompt,
      shots: parseDoOrDrinkShots(raw.shots),
      category,
      spice: parseSpice(raw.spice),
      ...(alt ? { altNonAlcohol: alt } : {}),
    });
  }
  return out;
}

export function normalizeWavelengthImportItems(
  items: unknown[],
  fallbackCategory: string,
): WavelengthSpectrum[] {
  const out: WavelengthSpectrum[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const parts = raw.split("|").map((part) => part.trim());
      const leftLabel = parts[0] ?? "";
      const rightLabel = parts[1] ?? "";
      if (!leftLabel || !rightLabel) continue;
      if (leftLabel.toLowerCase() === rightLabel.toLowerCase()) continue;
      const category =
        parts[2] && parts[2].length > 0 ? parts[2] : fallbackCategory;
      const entry: WavelengthSpectrum = {
        id: makeId("s"),
        leftLabel,
        rightLabel,
        category,
        difficulty: "medium",
      };
      const hint = parts.slice(3).join(" | ").trim();
      if (hint) entry.hint = hint;
      out.push(entry);
      continue;
    }
    if (!isRecord(raw)) continue;
    const leftLabel =
      typeof raw.leftLabel === "string"
        ? raw.leftLabel.trim()
        : typeof raw.left === "string"
          ? raw.left.trim()
          : "";
    const rightLabel =
      typeof raw.rightLabel === "string"
        ? raw.rightLabel.trim()
        : typeof raw.right === "string"
          ? raw.right.trim()
          : "";
    if (!leftLabel || !rightLabel) continue;
    if (leftLabel.toLowerCase() === rightLabel.toLowerCase()) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("s");
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    const entry: WavelengthSpectrum = {
      id,
      leftLabel,
      rightLabel,
      category,
      difficulty: parseDifficulty(raw.difficulty),
    };
    if (hint) entry.hint = hint;
    out.push(entry);
  }
  return out;
}

export function normalizeWordShakeImportItems(
  items: unknown[],
  fallbackCategory: string,
): WordShakeWord[] {
  const out: WordShakeWord[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const parts = raw.split("|").map((part) => part.trim());
      const word = (parts[0] ?? "").toUpperCase();
      if (!word || !/^[A-Z]+$/.test(word) || word.length < 3 || word.length > 14) continue;
      const category =
        parts[1] && parts[1].length > 0 ? parts[1] : fallbackCategory;
      const entry: WordShakeWord = { id: makeId("ws"), word, category };
      const hint = parts.slice(2).join(" | ").trim();
      if (hint) entry.hint = hint;
      out.push(entry);
      continue;
    }
    if (!isRecord(raw)) continue;
    const word = typeof raw.word === "string" ? raw.word.trim() : "";
    if (!word || !/^[A-Za-z]+$/.test(word) || word.length < 3 || word.length > 14) continue;
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("ws");
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    const entry: WordShakeWord = { id, word: word.toUpperCase(), category };
    if (hint) entry.hint = hint;
    out.push(entry);
  }
  return out;
}

export function normalizeRiddlesImportItems(
  items: unknown[],
  fallbackCategory: string,
): RiddleItem[] {
  const out: RiddleItem[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const parts = raw.split("|").map((part) => part.trim());
      const riddle = parts[0] ?? "";
      const answer = parts[1] ?? "";
      if (riddle.length < 4 || !answer) continue;
      const aliases = parseAcceptedLines(
        (parts[2] ?? "")
          .split(",")
          .map((alias) => alias.trim())
          .filter((alias) => alias.length > 0)
          .join("\n"),
      ).slice(0, 12);
      const category =
        parts[5] && parts[5].length > 0 ? parts[5] : fallbackCategory;
      const entry: RiddleItem = {
        id: makeId("rd"),
        riddle,
        answer,
        aliases,
        category,
        difficulty: parseDifficulty(parts[6]),
      };
      const hint = (parts[3] ?? "").trim();
      if (hint) entry.hint = hint;
      const explanation = (parts[4] ?? "").trim();
      if (explanation) entry.explanation = explanation;
      out.push(entry);
      continue;
    }
    if (!isRecord(raw)) continue;
    const riddle =
      typeof raw.riddle === "string"
        ? raw.riddle.trim()
        : typeof raw.prompt === "string"
          ? raw.prompt.trim()
          : typeof raw.text === "string"
            ? raw.text.trim()
            : "";
    const answer = typeof raw.answer === "string" ? raw.answer.trim() : "";
    if (riddle.length < 4 || !answer) continue;
    const rawAliases = Array.isArray(raw.aliases)
      ? raw.aliases.filter((alias): alias is string => typeof alias === "string")
      : typeof raw.aliases === "string"
        ? parseCommaOrLineList(raw.aliases)
        : Array.isArray(raw.acceptedAnswers)
          ? raw.acceptedAnswers.filter((alias): alias is string => typeof alias === "string")
          : [];
    const aliases = rawAliases
      .map((alias) => alias.trim())
      .filter((alias) => alias.length > 0)
      .slice(0, 12);
    const category =
      typeof raw.category === "string" && raw.category.trim().length > 0
        ? raw.category.trim()
        : fallbackCategory;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("rd");
    const entry: RiddleItem = {
      id,
      riddle,
      answer,
      aliases,
      category,
      difficulty: parseDifficulty(raw.difficulty),
    };
    const hint = typeof raw.hint === "string" ? raw.hint.trim() : "";
    if (hint) entry.hint = hint;
    const explanation = typeof raw.explanation === "string" ? raw.explanation.trim() : "";
    if (explanation) entry.explanation = explanation;
    out.push(entry);
  }
  return out;
}

export function clampText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  // Zod's .max() counts UTF-16 code units, so accumulate whole code points
  // until adding the next would exceed the budget (never splitting surrogates).
  let out = "";
  for (const codePoint of value) {
    if (out.length + codePoint.length > maxLength) break;
    out += codePoint;
  }
  return out.trim();
}

const DEFAULT_WINDOW_LABELS = ["Left", "Center", "Right"] as const;

/** Fills missing window labels from the defaults without repeating any label. */
function normalizeWindowLabels(labels: string[]): [string, string, string] {
  const used = new Set<string>();
  const resolve = (raw: string | undefined, slot: 0 | 1 | 2): string => {
    const provided = clampText((raw ?? "").trim(), 20);
    const label =
      provided ||
      DEFAULT_WINDOW_LABELS.find(
        (candidate) => !used.has(candidate.toLowerCase()),
      ) ||
      DEFAULT_WINDOW_LABELS[slot];
    used.add(label.toLowerCase());
    return label;
  };
  const first = resolve(labels[0], 0);
  const second = resolve(labels[1], 1);
  const third = resolve(labels[2], 2);
  return [first, second, third];
}

export function normalizeLastPeekImportItems(items: unknown[]): LastPeekArenaItem[] {
  const out: LastPeekArenaItem[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const parts = raw.split("|").map((part) => part.trim());
      const name = clampText(parts[0] ?? "", 60);
      const location = clampText(parts[1] ?? "", 80);
      const labelsPart = parts[2] ?? "";
      const flavor = clampText(parts[3] ?? "", 160);
      if (!name || !location || !labelsPart || !flavor) continue;
      const labels = labelsPart.split(",").map((label) => label.trim());
      const windowLabels = normalizeWindowLabels(labels);
      out.push({
        id: makeId("lp"),
        name,
        location,
        flavor,
        windowLabels,
        paletteKey: parseLastPeekPalette(parts[4]),
      });
      continue;
    }
    if (!isRecord(raw)) continue;
    const name = clampText(typeof raw.name === "string" ? raw.name.trim() : "", 60);
    const location = clampText(typeof raw.location === "string" ? raw.location.trim() : "", 80);
    const flavor = clampText(typeof raw.flavor === "string" ? raw.flavor.trim() : "", 160);
    if (!name || !location || !flavor) continue;
    const rawLabels = Array.isArray(raw.windowLabels)
      ? raw.windowLabels.filter((label): label is string => typeof label === "string")
      : typeof raw.windowLabels === "string"
        ? raw.windowLabels.split(",")
        : [];
    const windowLabels = normalizeWindowLabels(
      rawLabels.map((label) => label.trim()),
    );
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("lp");
    out.push({
      id,
      name,
      location,
      flavor,
      windowLabels,
      paletteKey: parseLastPeekPalette(raw.paletteKey),
    });
  }
  return out;
}

export function normalizeDoodleDriftImportItems(items: unknown[]): DoodleDriftPromptItem[] {
  const out: DoodleDriftPromptItem[] = [];
  for (const raw of items) {
    if (typeof raw === "string") {
      const parts = raw.split("|").map((part) => part.trim());
      const prompt = clampText(parts[0] ?? "", 120);
      const decoysPart = parts[1] ?? "";
      if (prompt.length < 3 || !decoysPart) continue;
      const seen = new Set<string>([prompt.toLowerCase()]);
      const decoys: string[] = [];
      for (const piece of decoysPart.split(",")) {
        const decoy = clampText(piece.trim(), 120);
        if (decoy.length < 3) continue;
        const key = decoy.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        decoys.push(decoy);
      }
      if (decoys.length < 2) continue;
      const entry: DoodleDriftPromptItem = {
        id: makeId("dd"),
        prompt,
        decoys: decoys.slice(0, 4),
        difficulty: parseDifficulty(parts[2]),
      };
      const tag = clampText(parts[3] ?? "", 32);
      if (tag) entry.tag = tag;
      out.push(entry);
      continue;
    }
    if (!isRecord(raw)) continue;
    const prompt = clampText(
      typeof raw.prompt === "string"
        ? raw.prompt.trim()
        : typeof raw.text === "string"
          ? raw.text.trim()
          : "",
      120,
    );
    if (prompt.length < 3) continue;
    const rawDecoys = Array.isArray(raw.decoys)
      ? raw.decoys.filter((decoy): decoy is string => typeof decoy === "string")
      : typeof raw.decoys === "string"
        ? raw.decoys.split(/[,\n]/)
        : [];
    const seen = new Set<string>([prompt.toLowerCase()]);
    const decoys: string[] = [];
    for (const rawDecoy of rawDecoys) {
      const decoy = clampText(rawDecoy.trim(), 120);
      if (decoy.length < 3) continue;
      const key = decoy.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      decoys.push(decoy);
    }
    if (decoys.length < 2) continue;
    const id = typeof raw.id === "string" && raw.id.length > 0 ? raw.id : makeId("dd");
    const entry: DoodleDriftPromptItem = {
      id,
      prompt,
      decoys: decoys.slice(0, 4),
      difficulty: parseDifficulty(raw.difficulty),
    };
    const tag = clampText(typeof raw.tag === "string" ? raw.tag.trim() : "", 32);
    if (tag) entry.tag = tag;
    out.push(entry);
  }
  return out;
}

export interface ImportMeta {
  title?: string;
  description?: string;
  category?: string;
  items: unknown[];
}

export function extractImportMeta(parsed: unknown): ImportMeta {
  if (Array.isArray(parsed)) {
    return { items: parsed };
  }
  if (isRecord(parsed)) {
    const itemsRaw = parsed.items;
    if (!Array.isArray(itemsRaw)) {
      throw new Error('The JSON object needs an "items" array.');
    }
    return {
      title: typeof parsed.title === "string" ? parsed.title : undefined,
      description: typeof parsed.description === "string" ? parsed.description : undefined,
      category: typeof parsed.category === "string" ? parsed.category : undefined,
      items: itemsRaw,
    };
  }
  throw new Error('Expected a pack object with an "items" array, or a plain array of items.');
}

export function slugifyFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "raucous-pack";
}
