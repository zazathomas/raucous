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

import { generateId } from "./crypto";
import { HttpError } from "./errors";
import { BUILTIN_PACKS_BY_ID, DEFAULT_BUILTIN_PACKS } from "./registry";

interface PackDbRow {
  id: string;
  game_id: string;
  title: string;
  description: string;
  category: string;
  is_builtin: number;
  author_profile_id: string | null;
  author_name: string | null;
  items_json: string;
  created_at: number;
  updated_at: number;
}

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

const PACK_ITEM_VALIDATORS: Record<
  string,
  {
    schema: {
      safeParse: (v: unknown) => {
        success: boolean;
        data?: unknown;
        error?: { issues: Array<{ path: (string | number)[]; message: string }> };
      };
    };
    label: string;
  }
> = {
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

function rowToMeta(row: PackDbRow): ContentPackMeta {
  const items = parseItemsJson(row.items_json);
  return {
    id: row.id,
    gameId: row.game_id,
    title: row.title,
    description: row.description,
    category: row.category,
    isBuiltin: row.is_builtin === 1,
    itemCount: items.length,
    authorProfileId: row.author_profile_id ?? null,
    authorName: row.author_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToFull(row: PackDbRow): ContentPackFull {
  const items = parseItemsJson(row.items_json);
  return {
    id: row.id,
    gameId: row.game_id,
    title: row.title,
    description: row.description,
    category: row.category,
    isBuiltin: row.is_builtin === 1,
    itemCount: items.length,
    authorProfileId: row.author_profile_id ?? null,
    authorName: row.author_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items,
  };
}

function builtinToMeta(pack: ContentPackFull): ContentPackMeta {
  return {
    id: pack.id,
    gameId: pack.gameId,
    title: pack.title,
    description: pack.description,
    category: pack.category,
    isBuiltin: true,
    itemCount: pack.items.length,
    authorProfileId: null,
    authorName: pack.authorName ?? null,
    createdAt: pack.createdAt,
    updatedAt: pack.updatedAt,
  };
}

/**
 * Synchronous ContentPackProvider backed by the 59 bundled built-in packs plus
 * a preloaded snapshot of custom packs for a game. Passed into pure game engines
 * inside RoomDO with zero runtime D1 latency.
 */
export class SnapshotPackProvider implements ContentPackProvider {
  private readonly customById: Map<string, ContentPackFull>;
  private readonly allCustom: ContentPackFull[];

  constructor(customPacks: ContentPackFull[]) {
    this.allCustom = customPacks;
    this.customById = new Map(customPacks.map((p) => [p.id, p]));
  }

  listPacks(gameId?: string): ContentPackMeta[] {
    const builtins = (
      gameId ? DEFAULT_BUILTIN_PACKS.filter((p) => p.gameId === gameId) : DEFAULT_BUILTIN_PACKS
    ).map(builtinToMeta);
    const custom = (
      gameId ? this.allCustom.filter((p) => p.gameId === gameId) : this.allCustom
    ).map((p) => ({
      id: p.id,
      gameId: p.gameId,
      title: p.title,
      description: p.description,
      category: p.category,
      isBuiltin: false,
      itemCount: p.items.length,
      authorProfileId: p.authorProfileId,
      authorName: p.authorName,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));
    return [...builtins, ...custom];
  }

  getPack(packId: string): ContentPackFull | null {
    return BUILTIN_PACKS_BY_ID.get(packId) ?? this.customById.get(packId) ?? null;
  }
}

/**
 * In-memory per-game cache of custom packs for a Durable Object. The active
 * game's packs are populated at start, lazily reloaded from D1 after a DO
 * hibernation drops this map, and invalidated when the game ends or switches.
 */
export class GameCustomPackCache {
  private readonly byGameId = new Map<string, ContentPackFull[]>();

  constructor(private readonly loader: (gameId: string) => Promise<ContentPackFull[]>) {}

  async get(gameId: string): Promise<ContentPackFull[]> {
    const cached = this.byGameId.get(gameId);
    if (cached) return cached;
    const loaded = await this.loader(gameId);
    this.byGameId.set(gameId, loaded);
    return loaded;
  }

  setActive(gameId: string, packs: ContentPackFull[]): void {
    this.byGameId.clear();
    this.byGameId.set(gameId, packs);
  }

  invalidate(gameId: string): void {
    this.byGameId.delete(gameId);
  }

  clear(): void {
    this.byGameId.clear();
  }
}

export class D1PackService {
  constructor(private readonly db: D1Database) {}

  async listPacks(gameId?: string): Promise<ContentPackMeta[]> {
    const builtins = (
      gameId ? DEFAULT_BUILTIN_PACKS.filter((p) => p.gameId === gameId) : DEFAULT_BUILTIN_PACKS
    ).map(builtinToMeta);

    const stmt = gameId
      ? this.db
          .prepare(
            "SELECT id, game_id, title, description, category, is_builtin, author_profile_id, author_name, items_json, created_at, updated_at FROM content_packs WHERE is_builtin = 0 AND game_id = ? ORDER BY created_at ASC",
          )
          .bind(gameId)
      : this.db.prepare(
          "SELECT id, game_id, title, description, category, is_builtin, author_profile_id, author_name, items_json, created_at, updated_at FROM content_packs WHERE is_builtin = 0 ORDER BY created_at ASC",
        );

    const { results } = await stmt.all<PackDbRow>();
    const custom = (results ?? []).map(rowToMeta);
    return [...builtins, ...custom];
  }

  async loadCustomPacksForGame(gameId: string): Promise<ContentPackFull[]> {
    const { results } = await this.db
      .prepare(
        "SELECT id, game_id, title, description, category, is_builtin, author_profile_id, author_name, items_json, created_at, updated_at FROM content_packs WHERE is_builtin = 0 AND game_id = ? ORDER BY created_at ASC",
      )
      .bind(gameId)
      .all<PackDbRow>();
    return (results ?? []).map(rowToFull);
  }

  async getPack(packId: string): Promise<ContentPackFull | null> {
    const builtin = BUILTIN_PACKS_BY_ID.get(packId);
    if (builtin) return builtin;

    const row = await this.db
      .prepare(
        "SELECT id, game_id, title, description, category, is_builtin, author_profile_id, author_name, items_json, created_at, updated_at FROM content_packs WHERE id = ?",
      )
      .bind(packId)
      .first<PackDbRow>();
    return row ? rowToFull(row) : null;
  }

  async createPack(
    input: CreatePackRequest,
    author?: ClubProfilePublic | null,
  ): Promise<ContentPackFull> {
    const items = validatePackItems(input.gameId, input.items);
    const id = generateId();
    const now = Date.now();
    const description = input.description ?? "";
    const category = input.category.trim() ? input.category : "General";
    const itemsJson = JSON.stringify(items);

    await this.db
      .prepare(
        `INSERT INTO content_packs
          (id, game_id, title, description, category, is_builtin, author_profile_id, author_name, items_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.gameId,
        input.title,
        description,
        category,
        author?.id ?? null,
        author?.displayName ?? null,
        itemsJson,
        now,
        now,
      )
      .run();

    return {
      id,
      gameId: input.gameId,
      title: input.title,
      description,
      category,
      isBuiltin: false,
      itemCount: items.length,
      authorProfileId: author?.id ?? null,
      authorName: author?.displayName ?? null,
      createdAt: now,
      updatedAt: now,
      items,
    };
  }

  async updatePack(
    packId: string,
    input: UpdatePackRequest,
    actorProfile?: ClubProfilePublic | null,
  ): Promise<ContentPackFull> {
    if (BUILTIN_PACKS_BY_ID.has(packId)) {
      throw new HttpError(403, "Built-in packs cannot be edited.", "BUILTIN_PACK_READONLY");
    }
    const existing = await this.db
      .prepare(
        "SELECT id, game_id, title, description, category, is_builtin, author_profile_id, author_name, items_json, created_at, updated_at FROM content_packs WHERE id = ?",
      )
      .bind(packId)
      .first<PackDbRow>();
    if (!existing) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    if (existing.is_builtin === 1) {
      throw new HttpError(403, "Built-in packs cannot be edited.", "BUILTIN_PACK_READONLY");
    }
    this.assertPackOwnership(existing, actorProfile);

    const nextTitle = input.title !== undefined ? input.title : existing.title;
    const nextDescription =
      input.description !== undefined ? input.description : existing.description;
    const nextCategory =
      input.category !== undefined
        ? input.category.trim()
          ? input.category
          : "General"
        : existing.category;
    const nextItems =
      input.items !== undefined
        ? validatePackItems(existing.game_id, input.items)
        : parseItemsJson(existing.items_json);
    const updatedAt = Date.now();

    await this.db
      .prepare(
        "UPDATE content_packs SET title = ?, description = ?, category = ?, items_json = ?, updated_at = ? WHERE id = ?",
      )
      .bind(nextTitle, nextDescription, nextCategory, JSON.stringify(nextItems), updatedAt, packId)
      .run();

    return {
      id: existing.id,
      gameId: existing.game_id,
      title: nextTitle,
      description: nextDescription,
      category: nextCategory,
      isBuiltin: false,
      itemCount: nextItems.length,
      authorProfileId: existing.author_profile_id ?? null,
      authorName: existing.author_name ?? null,
      createdAt: existing.created_at,
      updatedAt,
      items: nextItems,
    };
  }

  async deletePack(packId: string, actorProfile?: ClubProfilePublic | null): Promise<void> {
    if (BUILTIN_PACKS_BY_ID.has(packId)) {
      throw new HttpError(403, "Built-in packs cannot be deleted.", "BUILTIN_PACK_READONLY");
    }
    const existing = await this.db
      .prepare("SELECT id, is_builtin, author_profile_id FROM content_packs WHERE id = ?")
      .bind(packId)
      .first<Pick<PackDbRow, "id" | "is_builtin" | "author_profile_id">>();
    if (!existing) {
      throw new HttpError(404, "Pack not found.", "PACK_NOT_FOUND");
    }
    if (existing.is_builtin === 1) {
      throw new HttpError(403, "Built-in packs cannot be deleted.", "BUILTIN_PACK_READONLY");
    }
    this.assertPackOwnership(existing, actorProfile);

    await this.db.prepare("DELETE FROM content_packs WHERE id = ?").bind(packId).run();
  }

  private assertPackOwnership(
    pack: Pick<PackDbRow, "author_profile_id">,
    actorProfile?: ClubProfilePublic | null,
  ): void {
    if (!pack.author_profile_id) return;
    if (!actorProfile || actorProfile.id !== pack.author_profile_id) {
      throw new HttpError(
        403,
        "Only the Club Profile that created this pack can edit or delete it.",
        "FORBIDDEN",
      );
    }
  }
}
