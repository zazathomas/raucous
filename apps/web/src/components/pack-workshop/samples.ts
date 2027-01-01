import type {
  BanterRoundType,
  Difficulty,
  DoOrDrinkCardType,
  DoOrDrinkSpice,
  NaWhoSpice,
} from "@raucous/shared";

import { clampText } from "./importNormalizers";
import { makeId, parseAcceptedLines, parseLastPeekPalette } from "./types";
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
  WordShakeDraft,
  WorkshopGameId,
} from "./types";

/* -------------------------------------------------------------------------- */
/* Subcategory presets                                                        */
/* -------------------------------------------------------------------------- */
export const BUILTIN_TRIVIA_SUBCATEGORIES = [
  "Nigerian Trivia",
  "Movies & TV",
  "Occupations & Careers",
  "General Knowledge",
  "Science & Tech",
  "World & Food",
  "Music & Sports",
] as const;

export const DEFAULT_TRIVIA_SUBCATEGORY = "General Knowledge";
export const DEFAULT_DEBATE_CATEGORY = "Hot Takes";

/* -------------------------------------------------------------------------- */
/* Sample JSON templates for Import                                           */
/* -------------------------------------------------------------------------- */

export const SAMPLE_PACK_JSON: Record<WorkshopGameId, string> = {
  trivia: `{
  "title": "Naija Friday Night Trivia",
  "description": "Afrobeats, Nollywood and Naija food questions for a lively night.",
  "category": "Nigerian Trivia",
  "items": [
    {
      "type": "multiple_choice",
      "prompt": "Which city hosts the annual Calabar Carnival?",
      "options": ["Calabar", "Ibadan", "Kano", "Enugu"],
      "correctIndex": 0,
      "category": "Naija Culture",
      "difficulty": "easy",
      "explanation": "The Calabar Carnival is held every December in Cross River State."
    },
    {
      "type": "open_text",
      "prompt": "What is the popular Nigerian rice dish often debated at parties?",
      "acceptedAnswers": ["Jollof", "Jollof rice"],
      "category": "Naija Food",
      "difficulty": "easy"
    }
  ]
}`,
  charades: `{
  "title": "Owambe Charades",
  "description": "Act out the chaos of a Lagos owambe and everyday Naija life.",
  "category": "Naija Life",
  "items": [
    {
      "text": "A danfo conductor hanging from the bus door",
      "category": "Lagos Life",
      "difficulty": "medium",
      "hint": "Yellow bus, loud voice"
    },
    {
      "text": "Dancing at an owambe when the live band starts",
      "category": "Party",
      "difficulty": "easy",
      "hint": "Spray money"
    }
  ]
}`,
  imposter: `{
  "title": "Naija Imposter",
  "description": "Everyone knows the word except the imposter - Naija edition.",
  "category": "Naija Classics",
  "items": [
    {
      "word": "Jollof",
      "category": "Food & Drink",
      "difficulty": "easy",
      "hint": "A party favourite"
    },
    {
      "word": "Danfo",
      "category": "Lagos Life",
      "difficulty": "medium",
      "hint": "Yellow and noisy"
    }
  ]
}`,
  debate: `{
  "title": "Naija Hot Takes",
  "description": "Lively motions for Lagos traffic, food and family group chats.",
  "category": "Hot Takes",
  "items": [
    {
      "motion": "Jollof rice is best cooked over firewood",
      "category": "Food Fights",
      "difficulty": "medium",
      "context": "Defend your stance with a party story"
    },
    {
      "motion": "Third Mainland Bridge traffic builds character",
      "category": "Lagos Life",
      "difficulty": "medium",
      "context": "A 4pm trip that ends at 9pm"
    }
  ]
}`,
  npat: `{
  "title": "Owambe Columns",
  "description": "Five Naija party-flavoured columns: names, places, food, stars and everyday things.",
  "category": "Naija Mix",
  "items": [
    {
      "label": "Nigerian Name",
      "placeholder": "e.g. Chinedu, Amina, Tunde...",
      "hint": "Any Naija first name"
    },
    {
      "label": "Naija Food / Drink",
      "placeholder": "e.g. Jollof, Zobo, Suya...",
      "hint": "Local chop or drink"
    },
    {
      "label": "Lagos / Naija Place",
      "placeholder": "e.g. Ikeja, Aba, Calabar...",
      "hint": "A city, town or landmark"
    },
    {
      "label": "Nigerian Artist / Celeb",
      "placeholder": "e.g. Burna Boy, Genevieve...",
      "hint": "Musician, actor or public figure"
    },
    {
      "label": "Everyday Thing",
      "placeholder": "e.g. Generator, Danfo, Keke...",
      "hint": "Something you see every day"
    }
  ]
}`,
  taboo: `{
  "title": "Taboo Naija Classics",
  "description": "Explain the word without saying any of the forbidden words.",
  "category": "Naija Classics",
  "items": [
    {
      "word": "Jollof",
      "forbidden": ["Party", "Rice", "Stew", "Naija"],
      "category": "Food & Drink",
      "difficulty": "easy"
    },
    {
      "word": "Danfo",
      "forbidden": ["Yellow", "Bus", "Conductor", "Lagos"],
      "category": "Lagos Life",
      "difficulty": "medium"
    },
    {
      "word": "NEPA",
      "forbidden": ["Light", "Power", "Bill", "Darkness"],
      "category": "Lagos Life",
      "difficulty": "hard"
    }
  ]
}`,
  nawho: `{
  "title": "Most Likely To… Group Chat Chaos",
  "description": "Most likely to... Nigerian family chat edition.",
  "category": "Family & WhatsApp",
  "items": [
    {
      "prompt": "Say \\"I'm five minutes away\\" while still choosing an outfit",
      "category": "Punctuality",
      "spice": "chill"
    },
    {
      "prompt": "Forward a 12-minute voice note without listening past minute one",
      "category": "Family & WhatsApp",
      "spice": "chaos"
    },
    {
      "prompt": "Ask for the sender's account number when a voice note starts with tears",
      "category": "Money & Adulting",
      "spice": "spicy"
    }
  ]
}`,
  banter: `{
  "title": "Lagos Caption Clash",
  "description": "Write the sharpest caption for everyday Naija chaos.",
  "category": "Lagos Life",
  "items": [
    {
      "prompt": "A danfo conductor hanging from the bus begging you to \\"enter with your change\\"",
      "category": "Lagos Life",
      "roundType": "standard"
    },
    {
      "prompt": "NEPA takes the light exactly as your Zoom interview begins",
      "category": "Lagos Life",
      "roundType": "standard"
    },
    {
      "prompt": "Your aunty's reaction to your new tattoo at the wedding reception",
      "category": "Family Events",
      "roundType": "final"
    }
  ]
}`,
  doordrink: `{
  "title": "Lagos House Party Do or Drink",
  "description": "Bold Naija dares and Take-a-Shot-If confessions.",
  "category": "Naija Edition",
  "items": [
    {
      "type": "solo",
      "prompt": "Call a friend on speaker and ask to borrow ₦50,000 with a completely straight face — or take 2 shots.",
      "shots": 2,
      "category": "Naija Chaos",
      "spice": "chaos"
    },
    {
      "type": "table",
      "prompt": "Take 1 shot if you have ever told someone \\"I'm five minutes away\\" while still entering the shower.",
      "shots": 1,
      "category": "Everyday Naija",
      "spice": "chill"
    }
  ]
}`,
  wavelength: `{
  "title": "Friday Night Spectrums",
  "description": "Outrageous sliding scales for one-clue crowd guesses.",
  "category": "Naija Edition",
  "items": [
    {
      "leftLabel": "Sapa",
      "rightLabel": "Soft Life",
      "category": "Naija Edition",
      "difficulty": "easy",
      "hint": "Think bank alert vs endless brunch"
    },
    {
      "leftLabel": "Danfo",
      "rightLabel": "G-Wagon",
      "category": "Naija Edition",
      "difficulty": "medium"
    }
  ]
}`,
  wordshake: `{
  "title": "Word Shake Naija Bonus Words",
  "description": "Theme bonus words that score extra when they show up on a shaken letter grid.",
  "category": "Naija Vibes",
  "items": [
    {
      "word": "JOLLOF",
      "category": "Naija Vibes",
      "hint": "Party rice everyone fights over"
    },
    {
      "word": "OWAMBE",
      "category": "Naija Vibes",
      "hint": "Big Lagos party with aso-ebi"
    }
  ]
}`,
  riddles: `{
  "title": "Naija Folktale Riddles",
  "description": "Classic trickster riddles and Naija brainteasers for the whole table.",
  "category": "Naija Folktales",
  "items": [
    {
      "riddle": "I have towns but no houses, forests but no trees, and water but no fish. What am I?",
      "answer": "A map",
      "aliases": ["map", "world map"],
      "hint": "Fold me up and put me in your pocket on a road trip",
      "explanation": "A map shows towns, forests, and rivers without holding any of them.",
      "category": "Classic",
      "difficulty": "easy"
    },
    {
      "riddle": "What has a head, a tail, but no body?",
      "answer": "A coin",
      "aliases": ["coin", "naira coin"],
      "hint": "You flip me during a coin toss",
      "category": "Classic",
      "difficulty": "medium"
    }
  ]
}`,
  lastpeek: `{
  "title": "Lagos Rooftop Showdown Arenas",
  "description": "Tactical cover windows across rooftops, markets and neon alleys.",
  "category": "Night Ops",
  "items": [
    {
      "name": "Ikeja Rooftop",
      "location": "Ikeja, Lagos",
      "flavor": "AC units and a billboard glow turn every window into a silhouette.",
      "windowLabels": ["Water Tank", "Billboard", "AC Unit"],
      "paletteKey": "rooftop"
    },
    {
      "name": "Balogun Market Aisle",
      "location": "Lagos Island",
      "flavor": "Traders' canopies and stacked crates make every aisle a shooting gallery.",
      "windowLabels": ["Left Stall", "Center Aisle", "Right Stall"],
      "paletteKey": "market"
    }
  ]
}`,
  doodledrift: `{
  "title": "Naija Sketchbook Chaos",
  "description": "Absurd Naija prompts with plausible decoys for loud Doodle Drift telephone chains.",
  "category": "Naija Sketch Chaos",
  "items": [
    {
      "prompt": "A goat driving a yellow danfo",
      "decoys": [
        "A goat riding a bicycle to market",
        "A ram driving a keke napep",
        "A goat blowing a traffic whistle"
      ],
      "difficulty": "easy",
      "tag": "Lagos Chaos"
    },
    {
      "prompt": "A wedding MC fighting for the last plate of jollof",
      "decoys": [
        "A wedding MC eating jollof rice on stage",
        "An auntie guarding a steaming pot of jollof",
        "Two groomsmen wrestling over puff-puff"
      ],
      "difficulty": "medium",
      "tag": "Owambe"
    }
  ]
}`,
};


/* -------------------------------------------------------------------------- */
/* Bulk paste parsers                                                         */
/* -------------------------------------------------------------------------- */

export function parseBulkWords(
  raw: string,
  defaultCategory: string,
  defaultDifficulty: Difficulty,
): ImposterDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: ImposterDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const word = parts[0] ?? "";
    if (!word) continue;
    const category = parts[1] && parts[1].length > 0 ? parts[1] : defaultCategory || "Custom";
    const rawDifficulty = (parts[2] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    const hint = parts.slice(3).join(" | ").trim();
    result.push({
      id: makeId("w"),
      word,
      category,
      difficulty,
      hint,
    });
  }
  return result;
}


export function parseBulkPrompts(
  raw: string,
  defaultCategory: string,
  defaultDifficulty: Difficulty,
): CharadesDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: CharadesDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const text = parts[0] ?? "";
    if (!text) continue;
    const category = parts[1] && parts[1].length > 0 ? parts[1] : defaultCategory || "General";
    const rawDifficulty = (parts[2] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    const hint = parts[3] ?? "";
    result.push({
      id: makeId("p"),
      text,
      category,
      difficulty,
      hint,
    });
  }
  return result;
}


export function parseBulkTopics(
  raw: string,
  defaultCategory: string,
  defaultDifficulty: Difficulty,
): DebateDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: DebateDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const motion = parts[0] ?? "";
    if (!motion) continue;
    const category =
      parts[1] && parts[1].length > 0 ? parts[1] : defaultCategory || "Hot Takes";
    const rawDifficulty = (parts[2] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    const context = parts.slice(3).join(" | ").trim();
    result.push({
      id: makeId("t"),
      motion,
      category,
      difficulty,
      context,
    });
  }
  return result;
}


export function parseBulkSpectra(
  raw: string,
  defaultCategory: string,
  defaultDifficulty: Difficulty,
): SpectrumDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: SpectrumDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const leftLabel = parts[0] ?? "";
    const rightLabel = parts[1] ?? "";
    if (!leftLabel || !rightLabel) continue;
    if (leftLabel.toLowerCase() === rightLabel.toLowerCase()) continue;
    const category =
      parts[2] && parts[2].length > 0 ? parts[2] : defaultCategory || "Naija Edition";
    const rawDifficulty = (parts[3] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    const hint = parts.slice(4).join(" | ").trim();
    result.push({
      id: makeId("s"),
      leftLabel,
      rightLabel,
      category,
      difficulty,
      hint,
    });
  }
  return result;
}

export function parseBulkWordShakeWords(
  raw: string,
  defaultCategory: string,
): WordShakeDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: WordShakeDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const word = (parts[0] ?? "").toUpperCase();
    if (!word || !/^[A-Z]+$/.test(word) || word.length < 3 || word.length > 14) continue;
    const category =
      parts[1] && parts[1].length > 0 ? parts[1] : defaultCategory || "Bonus Word";
    const hint = parts.slice(2).join(" | ").trim();
    result.push({
      id: makeId("ws"),
      word,
      category,
      hint,
    });
  }
  return result;
}

export function parseBulkRiddles(
  raw: string,
  defaultCategory: string,
  defaultDifficulty: Difficulty,
): RiddleDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: RiddleDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const riddle = parts[0] ?? "";
    const answer = parts[1] ?? "";
    if (riddle.length < 4 || !answer) continue;
    const aliasesText = parseAcceptedLines(
      (parts[2] ?? "")
        .split(",")
        .map((alias) => alias.trim())
        .filter((alias) => alias.length > 0)
        .join("\n"),
    ).join("\n");
    const hint = parts[3] ?? "";
    const explanation = parts[4] ?? "";
    const category =
      parts[5] && parts[5].length > 0 ? parts[5] : defaultCategory || "Classic";
    const rawDifficulty = (parts[6] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    result.push({
      id: makeId("rd"),
      riddle,
      answer,
      aliasesText,
      hint,
      explanation,
      category,
      difficulty,
    });
  }
  return result;
}

const LASTPEEK_PALETTE_KEYS: readonly string[] = [
  "rooftop",
  "courtyard",
  "arcade",
  "harbor",
  "neon",
  "market",
];

export function parseBulkLastPeekArenas(raw: string): LastPeekArenaDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: LastPeekArenaDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    // Clamp to server schema limits so bulk-pasted rows never fail with an opaque 400.
    const name = clampText((parts[0] ?? "").trim(), 60);
    const location = clampText((parts[1] ?? "").trim(), 80);
    const labelsPart = parts[2] ?? "";
    if (!name || !location || !labelsPart) continue;
    const labels = labelsPart.split(",").map((label) => label.trim());
    const windowLabels: [string, string, string] = [
      clampText((labels[0] || "Left").trim(), 20),
      clampText((labels[1] || "Center").trim(), 20),
      clampText((labels[2] || "Right").trim(), 20),
    ];
    // Extra pipes belong to the flavor line; keep an optional trailing palette column intact.
    const tail = (parts[parts.length - 1] ?? "").toLowerCase();
    const hasPaletteColumn =
      parts.length > 4 && LASTPEEK_PALETTE_KEYS.includes(tail);
    const flavor = clampText(
      (hasPaletteColumn ? parts.slice(3, -1) : parts.slice(3)).join("|").trim(),
      160,
    );
    if (!flavor) continue;
    result.push({
      id: makeId("lp"),
      name,
      location,
      flavor,
      windowLabels,
      paletteKey: parseLastPeekPalette(hasPaletteColumn ? tail : parts[4]),
    });
  }
  return result;
}

export function parseBulkDoodleDriftPrompts(
  raw: string,
  defaultDifficulty: Difficulty,
): DoodleDriftPromptDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: DoodleDriftPromptDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    // Clamp to server schema limits so bulk-pasted rows never fail with an opaque 400.
    const prompt = clampText((parts[0] ?? "").trim(), 120);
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
    const slots = decoys.slice(0, 4);
    while (slots.length < 3) slots.push("");
    const rawDifficulty = (parts[2] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    const tag = clampText((parts[3] ?? "").trim(), 32);
    result.push({
      id: makeId("dd"),
      prompt,
      decoys: slots,
      difficulty,
      tag,
    });
  }
  return result;
}

export function parseBulkNpat(raw: string): NpatDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: NpatDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const label = parts[0] ?? "";
    if (!label) continue;
    result.push({
      id: makeId("c"),
      label,
      placeholder: parts[1] ?? "",
      hint: parts.slice(2).join(" | ").trim(),
    });
  }
  return result;
}


export function parseBulkTaboo(
  raw: string,
  defaultCategory: string,
  defaultDifficulty: Difficulty,
): TabooDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: TabooDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const word = parts[0] ?? "";
    if (!word) continue;
    const forbiddenText = parseAcceptedLines(
      (parts[1] ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .join("\n"),
    ).join("\n");
    const category =
      parts[2] && parts[2].length > 0 ? parts[2] : defaultCategory || "Naija Classics";
    const rawDifficulty = (parts[3] ?? "").toLowerCase();
    const difficulty: Difficulty =
      rawDifficulty === "easy" || rawDifficulty === "medium" || rawDifficulty === "hard"
        ? rawDifficulty
        : defaultDifficulty;
    result.push({
      id: makeId("w"),
      word,
      forbiddenText,
      category,
      difficulty,
    });
  }
  return result;
}


export function parseBulkNaWho(
  raw: string,
  defaultCategory: string,
  defaultSpice: NaWhoSpice,
): NaWhoDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: NaWhoDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const prompt = parts[0] ?? "";
    if (!prompt) continue;
    const category =
      parts[1] && parts[1].length > 0
        ? parts[1]
        : defaultCategory || "Everyday & Relatable";
    const rawSpice = (parts[2] ?? "").toLowerCase();
    const spice: NaWhoSpice =
      rawSpice === "chill" || rawSpice === "chaos" || rawSpice === "spicy"
        ? rawSpice
        : defaultSpice;
    result.push({ id: makeId("p"), prompt, category, spice });
  }
  return result;
}


export function parseBulkBanter(
  raw: string,
  defaultCategory: string,
  defaultRoundType: BanterRoundType,
): BanterDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: BanterDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const prompt = parts[0] ?? "";
    if (!prompt) continue;
    const category =
      parts[1] && parts[1].length > 0 ? parts[1] : defaultCategory || "Lagos Life";
    const rawRound = (parts[2] ?? "").toLowerCase();
    const roundType: BanterRoundType =
      rawRound === "final" || rawRound === "final round" || rawRound === "standard"
        ? rawRound.startsWith("final")
          ? "final"
          : "standard"
        : defaultRoundType;
    result.push({ id: makeId("p"), prompt, category, roundType });
  }
  return result;
}


export function parseBulkDoOrDrink(
  raw: string,
  defaultCategory: string,
  defaultSpice: DoOrDrinkSpice,
  defaultType: DoOrDrinkCardType,
  defaultShots: 1 | 2 | 3,
): DoOrDrinkDraft[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const result: DoOrDrinkDraft[] = [];
  for (const line of lines) {
    const parts = line.split("|").map((part) => part.trim());
    const prompt = parts[0] ?? "";
    if (!prompt) continue;
    const rawType = (parts[1] ?? "").toLowerCase();
    const type: DoOrDrinkCardType =
      rawType === "table" || rawType === "solo" ? rawType : defaultType;
    const rawShots = Number.parseInt(parts[2] ?? "", 10);
    const shots: 1 | 2 | 3 =
      rawShots === 1 || rawShots === 2 || rawShots === 3 ? rawShots : defaultShots;
    const rawSpice = (parts[3] ?? "").toLowerCase();
    const spice: DoOrDrinkSpice =
      rawSpice === "chill" || rawSpice === "chaos" || rawSpice === "spicy"
        ? rawSpice
        : defaultSpice;
    const category =
      parts[4] && parts[4].length > 0 ? parts[4] : defaultCategory || "Naija Edition";
    result.push({
      id: makeId("d"),
      type,
      prompt,
      shots,
      category,
      spice,
      altNonAlcohol: "",
    });
  }
  return result;
}

