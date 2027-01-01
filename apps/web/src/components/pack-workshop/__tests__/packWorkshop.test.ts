import { LastPeekArenaItemSchema } from "@raucous/shared";
import { describe, expect, it } from "vitest";

import {
  clampText,
  normalizeCharadesImportItems,
  normalizeLastPeekImportItems,
  normalizeRiddlesImportItems,
  normalizeTriviaImportItems,
} from "../importNormalizers";
import { parseBulkDoodleDriftPrompts, parseBulkLastPeekArenas } from "../samples";
import {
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
  createBlankWordShake,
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
  riddleDraftToPayload,
  tabooDraftToPayload,
  toRiddleDraft,
  toTabooDraft,
  toTriviaDraft,
  triviaDraftToPayload,
} from "../types";

function hasLoneSurrogate(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

describe("Pack Workshop · trivia 8-option support & correctIndex remap (WEB-P2-03)", () => {
  it("preserves 7 and 8 options without truncation", () => {
    for (const count of [7, 8]) {
      const options = Array.from({ length: count }, (_, index) => `Option ${index + 1}`);
      const correctIndex = count - 1;
      const draft = toTriviaDraft({
        id: `q-${count}`,
        type: "multiple_choice",
        prompt: `Question with ${count} options?`,
        options,
        correctIndex,
      });
      expect(draft.options).toEqual(options);
      expect(draft.correctIndex).toBe(correctIndex);
      const payload = triviaDraftToPayload(draft, 0);
      expect(payload.ok).toBe(true);
      if (payload.ok) {
        expect(payload.value.options).toEqual(options);
        expect(payload.value.correctIndex).toBe(correctIndex);
      }
    }
  });

  it("remaps correctIndex to the surviving option when empty options are filtered", () => {
    const items = normalizeTriviaImportItems(
      [
        {
          prompt: "Which one is right?",
          type: "multiple_choice",
          options: ["Alpha", "", "Bravo", "  ", "Charlie", "Delta"],
          correctIndex: 4,
        },
      ],
      "General",
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.options).toEqual(["Alpha", "Bravo", "Charlie", "Delta"]);
    expect(items[0]?.correctIndex).toBe(2);
  });

  it("keeps all 8 surviving options and maps the last correctIndex", () => {
    const items = normalizeTriviaImportItems(
      [
        {
          prompt: "Eight options with one blank?",
          type: "multiple_choice",
          options: ["1", "", "2", "3", "4", "5", "6", "7", "8"],
          correctIndex: 8,
        },
      ],
      "General",
    );
    // Nine raw options truncate to the first 8 surviving entries.
    expect(items[0]?.options).toHaveLength(8);
    expect(items[0]?.correctIndex).toBe(7);
    expect(items[0]?.options?.at(7)).toBe("8");
  });

  it("throws a clear validation error when correctIndex points at a filtered-out option", () => {
    expect(() =>
      normalizeTriviaImportItems(
        [
          {
            prompt: "Broken selection?",
            type: "multiple_choice",
            options: ["Alpha", "", "Bravo"],
            correctIndex: 1,
          },
        ],
        "General",
      ),
    ).toThrow(/correctIndex 1/);
  });
});

describe("Pack Workshop · line-serialized riddle aliases & taboo forbidden (WEB-P3-07)", () => {
  it("round-trips comma-containing riddle aliases losslessly", () => {
    const draft = toRiddleDraft({
      id: "rd-dc",
      riddle: "Which US district has a capital of the same name?",
      answer: "Washington, D.C.",
      aliases: ["Washington, D.C.", "D.C.", "DC"],
      difficulty: "easy",
    });
    expect(draft.aliasesText).toBe("Washington, D.C.\nD.C.\nDC");
    const payload = riddleDraftToPayload(draft, 0, "Classic");
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      expect(payload.value.aliases).toEqual(["Washington, D.C.", "D.C.", "DC"]);
    }
  });

  it("round-trips comma-containing taboo forbidden entries losslessly", () => {
    const draft = toTabooDraft({
      id: "w-chili",
      word: "Chili",
      forbidden: ["Salt, Pepper", "Beans", "Tomato"],
      category: "Food & Drink",
      difficulty: "easy",
    });
    expect(draft.forbiddenText).toBe("Salt, Pepper\nBeans\nTomato");
    const payload = tabooDraftToPayload(draft, 0, "Food & Drink");
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      expect(payload.value.forbidden).toEqual(["Salt, Pepper", "Beans", "Tomato"]);
    }
  });

  it("preserves comma-containing entries imported from JSON string fields", () => {
    const riddles = normalizeRiddlesImportItems(
      [
        {
          riddle: "Which district is the US capital in?",
          answer: "Washington, D.C.",
          aliases: "Washington, D.C.\nDC",
        },
      ],
      "Classic",
    );
    expect(riddles[0]?.aliases).toEqual(["Washington, D.C.", "DC"]);
  });
});

describe("Pack Workshop · trivia round-trips (PW-01)", () => {
  it("preserves comma-containing accepted answers via newline serialization", () => {
    const draft = toTriviaDraft({
      id: "q-capital",
      type: "open_text",
      prompt: "What is the US capital?",
      acceptedAnswers: ["Washington, D.C.", "₦1,000"],
      difficulty: "easy",
    });
    expect(draft.acceptedText).toBe("Washington, D.C.\n₦1,000");
    const payload = triviaDraftToPayload(draft, 0);
    expect(payload.ok).toBe(true);
    if (payload.ok) {
      expect(payload.value.acceptedAnswers).toEqual(["Washington, D.C.", "₦1,000"]);
    }
  });

  it("preserves 2..6 options and valid correctIndex values without truncation", () => {
    for (const count of [2, 3, 4, 5, 6]) {
      const options = Array.from({ length: count }, (_, index) => `Option ${index + 1}`);
      const correctIndex = count - 1;
      const draft = toTriviaDraft({
        id: `q-${count}`,
        type: "multiple_choice",
        prompt: `Question with ${count} options?`,
        options,
        correctIndex,
      });
      expect(draft.options).toEqual(options);
      expect(draft.correctIndex).toBe(correctIndex);
      const payload = triviaDraftToPayload(draft, 0);
      expect(payload.ok).toBe(true);
      if (payload.ok) {
        expect(payload.value.options).toEqual(options);
        expect(payload.value.correctIndex).toBe(correctIndex);
      }
    }
  });
});

describe("Pack Workshop · import normalizers (CG-3)", () => {
  it("normalizes plain-string charades prompts with the fallback category", () => {
    const items = normalizeCharadesImportItems(
      ["Juggling oranges", { text: "Moonwalking", category: "Dance" }],
      "Party Tricks",
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      text: "Juggling oranges",
      category: "Party Tricks",
      difficulty: "medium",
    });
    expect(items[1]).toMatchObject({
      text: "Moonwalking",
      category: "Dance",
    });
  });

  it("normalizes trivia items with options, correctIndex, fallback category and accepted answers", () => {
    const items = normalizeTriviaImportItems(
      [
        {
          prompt: "Pick five?",
          type: "multiple_choice",
          options: ["A", "B", "C", "D", "E"],
          correctIndex: 4,
        },
        {
          prompt: "Capital?",
          type: "open_text",
          acceptedAnswers: ["Washington, D.C.", "DC"],
        },
      ],
      "General Knowledge",
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      prompt: "Pick five?",
      category: "General Knowledge",
      options: ["A", "B", "C", "D", "E"],
      correctIndex: 4,
    });
    expect(items[1]).toMatchObject({
      prompt: "Capital?",
      acceptedAnswers: ["Washington, D.C.", "DC"],
      category: "General Knowledge",
    });
  });
});

describe("Pack Workshop · UTF-16 safe clampText (CG-5)", () => {
  it("clamps by UTF-16 code units without splitting surrogate pairs", () => {
    const [arena] = normalizeLastPeekImportItems([
      {
        name: "🎨".repeat(40),
        location: "📍".repeat(50),
        flavor: "😀".repeat(100),
        windowLabels: ["L", "C", "R"],
      },
    ]);
    expect(arena).toBeDefined();
    if (!arena) return;
    expect(arena.name.length).toBeLessThanOrEqual(60);
    expect(arena.location.length).toBeLessThanOrEqual(80);
    expect(arena.flavor.length).toBeLessThanOrEqual(160);
    expect(arena.name.length).toBe(60);
    expect(hasLoneSurrogate(arena.name)).toBe(false);
    expect(hasLoneSurrogate(arena.location)).toBe(false);
    expect(hasLoneSurrogate(arena.flavor)).toBe(false);
    expect(LastPeekArenaItemSchema.safeParse(arena).success).toBe(true);
  });
});

describe("Pack Workshop · bulk paste UTF-16 safe clamp (U5)", () => {
  it("clamps bulk Last Peek rows without splitting surrogate pairs", () => {
    const name = "🎨".repeat(40);
    const location = "📍".repeat(50);
    const flavor = "😀".repeat(100);
    const row = `${name}|${location}|Left,Center,Right|${flavor}`;
    const [arena] = parseBulkLastPeekArenas(row);
    expect(arena).toBeDefined();
    if (!arena) return;
    expect(arena.name.length).toBeLessThanOrEqual(60);
    expect(arena.name.length).toBe(60);
    expect(arena.location.length).toBeLessThanOrEqual(80);
    expect(arena.flavor.length).toBeLessThanOrEqual(160);
    expect(hasLoneSurrogate(arena.name)).toBe(false);
    expect(hasLoneSurrogate(arena.location)).toBe(false);
    expect(hasLoneSurrogate(arena.flavor)).toBe(false);
    expect(LastPeekArenaItemSchema.safeParse(arena).success).toBe(true);
  });

  it("clamps bulk Doodle Drift prompts, decoys and tags without splitting surrogate pairs", () => {
    const prompt = "🐙".repeat(70);
    const decoyA = "🦄".repeat(70);
    const decoyB = "🐸".repeat(70);
    const tag = "🎈".repeat(30);
    const [draft] = parseBulkDoodleDriftPrompts(
      `${prompt}|${decoyA},${decoyB}|hard|${tag}`,
      "medium",
    );
    expect(draft).toBeDefined();
    if (!draft) return;
    expect(draft.prompt.length).toBeLessThanOrEqual(120);
    expect(draft.prompt.length).toBe(120);
    expect(draft.decoys).toHaveLength(3);
    for (const decoy of draft.decoys) {
      expect(decoy.length).toBeLessThanOrEqual(120);
      expect(hasLoneSurrogate(decoy)).toBe(false);
    }
    expect(draft.tag.length).toBeLessThanOrEqual(32);
    expect(draft.tag.length).toBe(32);
    expect(hasLoneSurrogate(draft.prompt)).toBe(false);
    expect(hasLoneSurrogate(draft.tag)).toBe(false);
  });

  it("exports clampText that keeps whole code points within the UTF-16 limit", () => {
    expect(clampText("🎨".repeat(3), 4)).toBe("🎨🎨");
    expect(hasLoneSurrogate(clampText("🎨🎨🎨", 5))).toBe(false);
  });
});

describe("Pack Workshop · bulk paste prunes pristine blank starters (WEB-P3-01)", () => {
  it("detects every seeded blank starter as blank while keeping user-edited drafts", () => {
    const cases: Array<{
      name: string;
      blank: unknown;
      edited: unknown;
      isBlank: (draft: never) => boolean;
    }> = [
      {
        name: "charades",
        blank: createBlankCharades("Naija Life"),
        edited: { ...createBlankCharades("Naija Life"), text: "Danfo conductor" },
        isBlank: isBlankCharadesDraft as (draft: never) => boolean,
      },
      {
        name: "imposter",
        blank: createBlankImposter("Custom"),
        edited: { ...createBlankImposter("Custom"), word: "Jollof" },
        isBlank: isBlankImposterDraft as (draft: never) => boolean,
      },
      {
        name: "debate",
        blank: createBlankDebate("Hot Takes"),
        edited: { ...createBlankDebate("Hot Takes"), motion: "Jollof is best" },
        isBlank: isBlankDebateDraft as (draft: never) => boolean,
      },
      {
        name: "npat",
        blank: createBlankNpat(),
        edited: { ...createBlankNpat(), label: "Nigerian Name" },
        isBlank: isBlankNpatDraft as (draft: never) => boolean,
      },
      {
        name: "taboo",
        blank: createBlankTaboo("Naija Classics"),
        edited: { ...createBlankTaboo("Naija Classics"), word: "Jollof" },
        isBlank: isBlankTabooDraft as (draft: never) => boolean,
      },
      {
        name: "nawho",
        blank: createBlankNaWho("Everyday & Relatable"),
        edited: { ...createBlankNaWho("Everyday & Relatable"), prompt: "Laughs at own joke" },
        isBlank: isBlankNaWhoDraft as (draft: never) => boolean,
      },
      {
        name: "banter",
        blank: createBlankBanter("Lagos Life"),
        edited: { ...createBlankBanter("Lagos Life"), prompt: "Caption this" },
        isBlank: isBlankBanterDraft as (draft: never) => boolean,
      },
      {
        name: "doordrink",
        blank: createBlankDoOrDrink("Naija Edition"),
        edited: { ...createBlankDoOrDrink("Naija Edition"), prompt: "Call a friend" },
        isBlank: isBlankDoOrDrinkDraft as (draft: never) => boolean,
      },
      {
        name: "wavelength",
        blank: createBlankSpectrum("Naija Edition"),
        edited: { ...createBlankSpectrum("Naija Edition"), leftLabel: "Sapa" },
        isBlank: isBlankSpectrumDraft as (draft: never) => boolean,
      },
      {
        name: "wordshake",
        blank: createBlankWordShake("Bonus Word"),
        edited: { ...createBlankWordShake("Bonus Word"), word: "JOLLOF" },
        isBlank: isBlankWordShakeDraft as (draft: never) => boolean,
      },
      {
        name: "riddles",
        blank: createBlankRiddle("Classic"),
        edited: { ...createBlankRiddle("Classic"), riddle: "What has keys?" },
        isBlank: isBlankRiddleDraft as (draft: never) => boolean,
      },
      {
        name: "lastpeek",
        blank: createBlankLastPeekArena(),
        edited: { ...createBlankLastPeekArena(), name: "Rooftop" },
        isBlank: isBlankLastPeekArenaDraft as (draft: never) => boolean,
      },
      {
        name: "doodledrift",
        blank: createBlankDoodleDriftPrompt(),
        edited: { ...createBlankDoodleDriftPrompt(), prompt: "Draw a whale" },
        isBlank: isBlankDoodleDriftPromptDraft as (draft: never) => boolean,
      },
    ];

    for (const entry of cases) {
      expect(entry.isBlank(entry.blank as never), `${entry.name} blank starter`).toBe(true);
      expect(entry.isBlank(entry.edited as never), `${entry.name} edited draft`).toBe(false);
    }
  });

  it("filters a seeded blank starter before appending bulk items", () => {
    const starter = createBlankTaboo("Naija Classics");
    const parsed = [
      { ...createBlankTaboo("Naija Classics"), word: "Jollof", forbiddenText: "Party, Rice, Stew" },
    ];
    const next = [...[starter].filter((item) => !isBlankTabooDraft(item)), ...parsed];
    expect(next).toHaveLength(1);
    expect(next[0]).toBe(parsed[0]);
  });
});
