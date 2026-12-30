import type {
  BanterPrompt,
  DebateTopic,
  DoOrDrinkCard,
  ImposterWord,
  NaWhoPrompt,
  NpatCategory,
  RiddleItem,
  TabooCard,
  WavelengthSpectrum,
  WordShakeWord,
} from "@raucous/shared";

import {
  isRecord,
  makeId,
  parseDifficulty,
  parseDoOrDrinkShots,
  parseDoOrDrinkType,
  parseForbiddenInput,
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
      const aliases = (parts[2] ?? "")
        .split(",")
        .map((alias) => alias.trim())
        .filter((alias) => alias.length > 0)
        .slice(0, 12);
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
        ? raw.aliases.split(",")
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
