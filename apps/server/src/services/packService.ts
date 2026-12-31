import type { ContentPackProvider } from "@raucous/game-sdk";
import {
  BanterPromptSchema,
  CharadesPromptSchema,
  type ClubProfilePublic,
  type ContentPackFull,
  type ContentPackMeta,
  type CreatePackRequest,
  DebateTopicSchema,
  DoodleDriftPromptItemSchema,
  DoOrDrinkCardSchema,
  ImposterWordSchema,
  LastPeekArenaItemSchema,
  NaWhoPromptSchema,
  NpatCategorySchema,
  RiddleItemSchema,
  TabooCardSchema,
  TriviaQuestionSchema,
  type UpdatePackRequest,
  WavelengthSpectrumSchema,
  WordShakeWordSchema,
} from "@raucous/shared";
import { asc, eq } from "drizzle-orm";

import type { Database } from "../db/client.js";
import { type ContentPackRow, contentPacks } from "../db/schema.js";
import { HttpError } from "../errors.js";
import { generateId } from "./crypto.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseItemsJson(json: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const PACK_ITEM_VALIDATORS: Record<string, { schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { issues: Array<{ path: (string | number)[]; message: string }> } } }; label: string }> = {
  trivia: { schema: TriviaQuestionSchema, label: "trivia question" },
  charades: { schema: CharadesPromptSchema, label: "charades prompt" },
  imposter: { schema: ImposterWordSchema, label: "imposter word" },
  debate: { schema: DebateTopicSchema, label: "debate topic" },
  npat: { schema: NpatCategorySchema, label: "NPAT category" },
  taboo: { schema: TabooCardSchema, label: "Taboo card" },
  nawho: { schema: NaWhoPromptSchema, label: "Most Likely To prompt" },
  banter: { schema: BanterPromptSchema, label: "Banter prompt" },
  doordrink: { schema: DoOrDrinkCardSchema, label: "Do or Drink card" },
  wavelength: { schema: WavelengthSpectrumSchema, label: "On The Dial spectrum" },
  wordshake: { schema: WordShakeWordSchema, label: "Word Shake bonus word" },
  riddles: { schema: RiddleItemSchema, label: "riddle" },
  lastpeek: { schema: LastPeekArenaItemSchema, label: "Last Peek arena" },
  doodledrift: { schema: DoodleDriftPromptItemSchema, label: "Doodle Drift prompt" },
};

function validatePackItems(gameId: string, items: unknown[]): unknown[] {
  if (!Object.hasOwn(PACK_ITEM_VALIDATORS, gameId)) {
    throw new HttpError(400, `Unknown gameId: ${gameId}`, "INVALID_GAME_ID");
  }
  const entry = PACK_ITEM_VALIDATORS[gameId];
  if (!entry) {
    throw new HttpError(400, `Unknown gameId: ${gameId}`, "INVALID_GAME_ID");
  }
  const { schema, label } = entry;
  const seenIds = new Set<string>();

  return items.map((item, index) => {
    let candidate = item;
    if (isRecord(candidate)) {
      const idValue = candidate.id;
      if (idValue === undefined || idValue === null || idValue === "") {
        candidate = { ...candidate, id: generateId() };
      }
    }
    const parsed = schema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error?.issues[0];
      const path = issue && issue.path.length > 0 ? ` (${issue.path.join(".")})` : "";
      throw new HttpError(
        400,
        `Invalid ${label} at index ${index}${path}: ${issue?.message ?? "invalid value"}`,
        "INVALID_ITEMS",
      );
    }
    let data = parsed.data;
    if (isRecord(data)) {
      let idValue = typeof data.id === "string" ? data.id : "";
      if (idValue.trim().length === 0) {
        idValue = generateId();
        data = { ...data, id: idValue };
      } else if (seenIds.has(idValue)) {
        do {
          idValue = generateId();
        } while (seenIds.has(idValue));
        data = { ...data, id: idValue };
      }
      seenIds.add(idValue);
    }
    return data;
  });
}

export class PackService implements ContentPackProvider {
  constructor(private readonly db: Database) {}

  /**
   * Upsert built-in packs. Existing built-ins are refreshed when their content
   * changed; custom packs are never touched (only ids present in `packs`).
   */
  seedBuiltinPacks(packs: ContentPackFull[]): void {
    if (packs.length === 0) return;
    const now = Date.now();
    this.db.transaction((tx) => {
      for (const pack of packs) {
        const existing = tx
          .select()
          .from(contentPacks)
          .where(eq(contentPacks.id, pack.id))
          .get();

        const description = pack.description ?? "";
        const category = pack.category ?? "General";
        const itemsJson = JSON.stringify(pack.items);

        if (!existing) {
          tx.insert(contentPacks)
            .values({
              id: pack.id,
              gameId: pack.gameId,
              title: pack.title,
              description,
              category,
              isBuiltin: true,
              authorProfileId: null,
              authorName: pack.authorName ?? null,
              itemsJson,
              createdAt: pack.createdAt > 0 ? pack.createdAt : now,
              updatedAt: pack.updatedAt > 0 ? pack.updatedAt : now,
            })
            .run();
          continue;
        }

        const changed =
          existing.title !== pack.title ||
          existing.description !== description ||
          existing.category !== category ||
          existing.itemsJson !== itemsJson ||
          !existing.isBuiltin;
        if (changed) {
          tx.update(contentPacks)
            .set({
              title: pack.title,
              description,
              category,
              itemsJson,
              isBuiltin: true,
              updatedAt: now,
            })
            .where(eq(contentPacks.id, pack.id))
            .run();
        }
      }
    });
  }

  listPacks(gameId?: string): ContentPackMeta[] {
    const rows = gameId
      ? this.db
          .select()
          .from(contentPacks)
          .where(eq(contentPacks.gameId, gameId))
          .orderBy(asc(contentPacks.createdAt))
          .all()
      : this.db.select().from(contentPacks).orderBy(asc(contentPacks.createdAt)).all();
    return rows.map((row) => this.toMeta(row));
  }

  getPack(packId: string): ContentPackFull | null {
    const row = this.db.select().from(contentPacks).where(eq(contentPacks.id, packId)).get();
    return row ? this.toFull(row) : null;
  }

  createPack(input: CreatePackRequest, author?: ClubProfilePublic | null): ContentPackFull {
    const items = validatePackItems(input.gameId, input.items);
    const id = generateId();
    const now = Date.now();
    const description = input.description ?? "";
    const category = input.category.trim() ? input.category : "General";

    this.db
      .insert(contentPacks)
      .values({
        id,
        gameId: input.gameId,
        title: input.title,
        description,
        category,
        isBuiltin: false,
        authorProfileId: author?.id ?? null,
        authorName: author?.displayName ?? null,
        itemsJson: JSON.stringify(items),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const created = this.getPack(id);
    if (!created) {
      throw new Error("Failed to read back created pack");
    }
    return created;
  }

  updatePack(
    packId: string,
    input: UpdatePackRequest,
    actorProfile?: ClubProfilePublic | null,
  ): ContentPackFull {
    const existing = this.db
      .select()
      .from(contentPacks)
      .where(eq(contentPacks.id, packId))
      .get();
    if (!existing) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    if (existing.isBuiltin) {
      throw new HttpError(403, "Built-in packs cannot be edited.", "BUILTIN_PACK_READONLY");
    }
    this.assertPackOwnership(existing, actorProfile);

    const updates: {
      title?: string;
      description?: string;
      category?: string;
      itemsJson?: string;
      updatedAt: number;
    } = { updatedAt: Date.now() };

    if (input.title !== undefined) {
      updates.title = input.title;
    }
    if (input.description !== undefined) {
      updates.description = input.description;
    }
    if (input.category !== undefined) {
      updates.category = input.category.trim() ? input.category : "General";
    }
    if (input.items !== undefined) {
      updates.itemsJson = JSON.stringify(validatePackItems(existing.gameId, input.items));
    }

    this.db.update(contentPacks).set(updates).where(eq(contentPacks.id, packId)).run();

    const updated = this.getPack(packId);
    if (!updated) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    return updated;
  }

  deletePack(packId: string, actorProfile?: ClubProfilePublic | null): void {
    const existing = this.db
      .select()
      .from(contentPacks)
      .where(eq(contentPacks.id, packId))
      .get();
    if (!existing) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    if (existing.isBuiltin) {
      throw new HttpError(403, "Built-in packs cannot be deleted.", "BUILTIN_PACK_READONLY");
    }
    this.assertPackOwnership(existing, actorProfile);
    this.db.delete(contentPacks).where(eq(contentPacks.id, packId)).run();
  }

  /**
   * Profile-owned packs may only be modified or deleted by their author.
   * Guest-created custom packs (no owner) stay editable by anyone.
   */
  private assertPackOwnership(
    existing: ContentPackRow,
    actorProfile?: ClubProfilePublic | null,
  ): void {
    if (existing.authorProfileId === null) return;
    if (!actorProfile || actorProfile.id !== existing.authorProfileId) {
      throw new HttpError(
        403,
        "Only the pack's author can modify or delete this pack.",
        "FORBIDDEN",
      );
    }
  }

  private toMeta(row: ContentPackRow): ContentPackMeta {
    const items = parseItemsJson(row.itemsJson);
    return {
      id: row.id,
      gameId: row.gameId,
      title: row.title,
      description: row.description,
      category: row.category,
      isBuiltin: row.isBuiltin,
      itemCount: items.length,
      authorProfileId: row.authorProfileId,
      authorName: row.authorName,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toFull(row: ContentPackRow): ContentPackFull {
    const items = parseItemsJson(row.itemsJson);
    return {
      ...this.toMeta(row),
      items,
    };
  }
}
