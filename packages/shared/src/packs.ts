import { z } from "zod";

/* -------------------------------------------------------------------------- */
/* Shared pack vocabulary                                                     */
/* -------------------------------------------------------------------------- */

export const DifficultySchema = z.enum(["easy", "medium", "hard"]);
export type Difficulty = z.infer<typeof DifficultySchema>;

/* -------------------------------------------------------------------------- */
/* Trivia                                                                     */
/* -------------------------------------------------------------------------- */

export const TriviaQuestionTypeSchema = z.enum(["multiple_choice", "true_false", "open_text"]);
export type TriviaQuestionType = z.infer<typeof TriviaQuestionTypeSchema>;

const PACK_ID_MAX = 128;
const PACK_CATEGORY_MAX = 120;

export const TriviaQuestionSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  type: TriviaQuestionTypeSchema,
  prompt: z.string().min(1).max(600),
  options: z.array(z.string().max(200)).max(8).optional(),
  correctIndex: z.number().int().optional(),
  correctBool: z.boolean().optional(),
  acceptedAnswers: z.array(z.string().max(200)).max(20).optional(),
  explanation: z.string().max(600).optional(),
  category: z.string().max(PACK_CATEGORY_MAX).optional(),
  difficulty: DifficultySchema.default("medium"),
  pointsMultiplier: z.number().positive().optional(),
});
export type TriviaQuestion = z.infer<typeof TriviaQuestionSchema>;

/* -------------------------------------------------------------------------- */
/* Charades                                                                   */
/* -------------------------------------------------------------------------- */

export const CharadesPromptSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  text: z.string().min(1).max(300),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  difficulty: DifficultySchema.default("medium"),
  hint: z.string().max(300).optional(),
});
export type CharadesPrompt = z.infer<typeof CharadesPromptSchema>;

/* -------------------------------------------------------------------------- */
/* Imposter                                                                   */
/* -------------------------------------------------------------------------- */

export const ImposterWordSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  word: z.string().min(1).max(120),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  difficulty: DifficultySchema.default("medium"),
  hint: z.string().max(300).optional(),
});
export type ImposterWord = z.infer<typeof ImposterWordSchema>;

/* -------------------------------------------------------------------------- */
/* Debate                                                                     */
/* -------------------------------------------------------------------------- */

export const DebateTopicSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  motion: z.string().min(1).max(500),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  difficulty: DifficultySchema.default("medium"),
  context: z.string().max(800).optional(),
});
export type DebateTopic = z.infer<typeof DebateTopicSchema>;

/* -------------------------------------------------------------------------- */
/* Name · Place · Animal · Thing (NPAT)                                       */
/* -------------------------------------------------------------------------- */

export const NpatCategorySchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  label: z.string().min(1).max(PACK_CATEGORY_MAX),
  placeholder: z.string().max(120).optional(),
  hint: z.string().max(300).optional(),
});
export type NpatCategory = z.infer<typeof NpatCategorySchema>;

/* -------------------------------------------------------------------------- */
/* No Talk Am! (Naija Taboo)                                                  */
/* -------------------------------------------------------------------------- */

export const TabooCardSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  word: z.string().min(1).max(120),
  forbidden: z.array(z.string().min(1).max(120)).min(3).max(6),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  difficulty: DifficultySchema.default("medium"),
});
export type TabooCard = z.infer<typeof TabooCardSchema>;

/* -------------------------------------------------------------------------- */
/* Na Who? (Most Likely To…)                                                  */
/* -------------------------------------------------------------------------- */

export const NaWhoSpiceSchema = z.enum(["chill", "chaos", "spicy"]);
export type NaWhoSpice = z.infer<typeof NaWhoSpiceSchema>;

export const NaWhoPromptSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  prompt: z.string().min(1).max(400),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  spice: NaWhoSpiceSchema.default("chaos"),
});
export type NaWhoPrompt = z.infer<typeof NaWhoPromptSchema>;

/* -------------------------------------------------------------------------- */
/* Banter Battle (Caption Clash)                                              */
/* -------------------------------------------------------------------------- */

export const BanterRoundTypeSchema = z.enum(["standard", "final"]);
export type BanterRoundType = z.infer<typeof BanterRoundTypeSchema>;

export const BanterPromptSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  prompt: z.string().min(1).max(400),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  roundType: BanterRoundTypeSchema.default("standard"),
});
export type BanterPrompt = z.infer<typeof BanterPromptSchema>;

/* -------------------------------------------------------------------------- */
/* Do or Drink                                                                */
/* -------------------------------------------------------------------------- */

export const DoOrDrinkCardTypeSchema = z.enum(["solo", "table"]);
export type DoOrDrinkCardType = z.infer<typeof DoOrDrinkCardTypeSchema>;

export const DoOrDrinkSpiceSchema = z.enum(["chill", "chaos", "spicy"]);
export type DoOrDrinkSpice = z.infer<typeof DoOrDrinkSpiceSchema>;

export const DoOrDrinkCardSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  type: DoOrDrinkCardTypeSchema.default("solo"),
  prompt: z.string().min(1).max(400),
  shots: z.number().int().min(1).max(3).default(1),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  spice: DoOrDrinkSpiceSchema.default("chaos"),
  altNonAlcohol: z.string().max(300).optional(),
});
export type DoOrDrinkCard = z.infer<typeof DoOrDrinkCardSchema>;

/* -------------------------------------------------------------------------- */
/* On The Dial (Wavelength / Psychic Spectrum)                                */
/* -------------------------------------------------------------------------- */

export const WavelengthSpectrumSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  leftLabel: z.string().min(1).max(120),
  rightLabel: z.string().min(1).max(120),
  category: z.string().min(1).max(PACK_CATEGORY_MAX),
  difficulty: DifficultySchema.default("medium"),
  hint: z.string().max(300).optional(),
});
export type WavelengthSpectrum = z.infer<typeof WavelengthSpectrumSchema>;

/* -------------------------------------------------------------------------- */
/* Word Shake (Boggle-style Word Hunt Optional Bonus Packs)                   */
/* -------------------------------------------------------------------------- */

export const WordShakeWordSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  word: z
    .string()
    .trim()
    .min(3, "Words must be at least 3 letters.")
    .max(14, "Words must be at most 14 letters.")
    .regex(/^[A-Za-z]+$/, "Words may only contain letters A–Z."),
  category: z.string().trim().min(1).max(PACK_CATEGORY_MAX).default("Bonus"),
  hint: z.string().trim().max(120).optional(),
});
export type WordShakeWord = z.infer<typeof WordShakeWordSchema>;

/* -------------------------------------------------------------------------- */
/* Riddle Me This (Riddles)                                                   */
/* -------------------------------------------------------------------------- */

export const RiddleItemSchema = z.object({
  id: z.string().max(PACK_ID_MAX),
  riddle: z.string().trim().min(4, "Riddle text must be at least 4 characters.").max(420),
  answer: z.string().trim().min(1, "Answer is required.").max(100),
  aliases: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
  hint: z.string().trim().min(1).max(200).optional(),
  explanation: z.string().trim().max(240).optional(),
  category: z.string().trim().min(1).max(PACK_CATEGORY_MAX).default("Classic"),
  difficulty: DifficultySchema.default("medium"),
});
export type RiddleItem = z.infer<typeof RiddleItemSchema>;

/* -------------------------------------------------------------------------- */
/* Last Peek (Arenas)                                                         */
/* -------------------------------------------------------------------------- */

export const LastPeekPaletteKeySchema = z.enum([
  "rooftop",
  "courtyard",
  "arcade",
  "harbor",
  "neon",
  "market",
]);
export type LastPeekPaletteKey = z.infer<typeof LastPeekPaletteKeySchema>;

export const LastPeekArenaItemSchema = z.object({
  id: z.string().min(1).max(PACK_ID_MAX),
  name: z.string().trim().min(1).max(60),
  location: z.string().trim().min(1).max(80),
  flavor: z.string().trim().min(1).max(160),
  windowLabels: z.tuple([
    z.string().trim().min(1).max(20),
    z.string().trim().min(1).max(20),
    z.string().trim().min(1).max(20),
  ]),
  paletteKey: LastPeekPaletteKeySchema.default("rooftop"),
});
export type LastPeekArenaItem = z.infer<typeof LastPeekArenaItemSchema>;

/* -------------------------------------------------------------------------- */
/* Doodle Drift                                                               */
/* -------------------------------------------------------------------------- */

export const DoodleDriftPromptItemSchema = z.object({
  id: z.string().min(1).max(PACK_ID_MAX),
  prompt: z.string().trim().min(3, "Prompt must be at least 3 characters.").max(120),
  decoys: z
    .array(z.string().trim().min(3).max(120))
    .min(2, "Provide at least 2 plausible decoy prompts.")
    .max(4),
  difficulty: DifficultySchema.default("medium"),
  tag: z.string().trim().min(1).max(32).optional(),
});
export type DoodleDriftPromptItem = z.infer<typeof DoodleDriftPromptItemSchema>;

/* -------------------------------------------------------------------------- */
/* Content packs                                                              */
/* -------------------------------------------------------------------------- */

export const ContentPackMetaSchema = z.object({
  id: z.string(),
  gameId: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  isBuiltin: z.boolean(),
  itemCount: z.number().int().min(0),
  authorProfileId: z.string().nullable(),
  authorName: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type ContentPackMeta = z.infer<typeof ContentPackMetaSchema>;

export const ContentPackFullSchema = ContentPackMetaSchema.extend({
  items: z.array(z.unknown()),
});
export type ContentPackFullUntyped = z.infer<typeof ContentPackFullSchema>;

/** A pack meta plus its items, narrowed to the game's item type. */
export interface ContentPackFull<TItem = unknown> extends ContentPackMeta {
  items: TItem[];
}

/** Build a pack schema whose items are validated against a game's item schema. */
export function contentPackFullSchema<TItem extends z.ZodTypeAny>(itemSchema: TItem) {
  return ContentPackMetaSchema.extend({ items: z.array(itemSchema) });
}

export const CreatePackRequestSchema = z.object({
  gameId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(320),
  category: z.string().trim().max(80),
  items: z.array(z.unknown()).min(1).max(250),
  clubProfileToken: z.string().optional(),
});
export type CreatePackRequest = z.infer<typeof CreatePackRequestSchema>;

export const UpdatePackRequestSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(320).optional(),
  category: z.string().trim().max(80).optional(),
  items: z.array(z.unknown()).min(1).max(250).optional(),
});
export type UpdatePackRequest = z.infer<typeof UpdatePackRequestSchema>;

export const ImportPackRequestSchema = z.object({
  gameId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(320).optional(),
  category: z.string().trim().max(80).optional(),
  items: z.array(z.unknown()).min(1).max(250),
  clubProfileToken: z.string().optional(),
});
export type ImportPackRequest = z.infer<typeof ImportPackRequestSchema>;
