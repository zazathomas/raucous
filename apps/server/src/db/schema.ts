import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// ---------------------------------------------------------------------------
// Club profiles (cross-room identity)
// ---------------------------------------------------------------------------

export const clubProfiles = sqliteTable("club_profiles", {
  id: text("id").primaryKey(),
  /** Lowercased canonical handle. */
  handle: text("handle").notNull().unique(),
  displayName: text("display_name").notNull(),
  avatarColor: text("avatar_color").notNull(),
  avatarIcon: text("avatar_icon").notNull(),
  pinHash: text("pin_hash").notNull(),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: integer("locked_until"),
  createdAt: integer("created_at").notNull(),
});

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------

export const rooms = sqliteTable("rooms", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  /** 'lobby' | 'in_game' | 'closed' */
  status: text("status").notNull(),
  /** 'placement' | 'raw' */
  sessionScoringMode: text("session_scoring_mode").notNull(),
  hostParticipantId: text("host_participant_id"),
  roomTeamsJson: text("room_teams_json"),
  /** 'tv_only' | 'all_devices' — whether hype reactions play on TV only or TV + all phones when a TV is connected. */
  reactionAudioMode: text("reaction_audio_mode").notNull().default("tv_only"),
  createdAt: integer("created_at").notNull(),
  closedAt: integer("closed_at"),
});

// ---------------------------------------------------------------------------
// Room participants (per-room seats, optionally linked to a club profile)
// ---------------------------------------------------------------------------

export const roomParticipants = sqliteTable(
  "room_participants",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    deviceTokenHash: text("device_token_hash").notNull(),
    clubProfileId: text("club_profile_id").references(() => clubProfiles.id, {
      onDelete: "set null",
    }),
    nickname: text("nickname").notNull(),
    avatarColor: text("avatar_color").notNull(),
    avatarIcon: text("avatar_icon").notNull(),
    isGm: integer("is_gm", { mode: "boolean" }).notNull().default(false),
    /** 'playing' | 'moderating' */
    gmMode: text("gm_mode").notNull().default("playing"),
    sessionPoints: integer("session_points").notNull().default(0),
    gamesPlayed: integer("games_played").notNull().default(0),
    wins: integer("wins").notNull().default(0),
    lastGameDelta: integer("last_game_delta").notNull().default(0),
    winStreak: integer("win_streak").notNull().default(0),
    joinedAt: integer("joined_at").notNull(),
  },
  (table) => [
    index("room_participants_room_id_idx").on(table.roomId),
    uniqueIndex("room_participants_room_id_device_token_hash_idx").on(
      table.roomId,
      table.deviceTokenHash,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Completed game results
// ---------------------------------------------------------------------------

export const gameResults = sqliteTable(
  "game_results",
  {
    id: text("id").primaryKey(),
    roomId: text("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    gameId: text("game_id").notNull(),
    standingsJson: text("standings_json").notNull(),
    summary: text("summary"),
    finishedAt: integer("finished_at").notNull(),
  },
  (table) => [
    index("game_results_room_id_idx").on(table.roomId),
    index("game_results_game_id_idx").on(table.gameId),
  ],
);

// ---------------------------------------------------------------------------
// Content packs (builtin + user-authored)
// ---------------------------------------------------------------------------

export const contentPacks = sqliteTable(
  "content_packs",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("General"),
    isBuiltin: integer("is_builtin", { mode: "boolean" }).notNull().default(false),
    authorProfileId: text("author_profile_id").references(() => clubProfiles.id, {
      onDelete: "set null",
    }),
    authorName: text("author_name"),
    itemsJson: text("items_json").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [index("content_packs_game_id_idx").on(table.gameId)],
);

// ---------------------------------------------------------------------------
// Grouped schema + inferred row types
// ---------------------------------------------------------------------------

export const schema = {
  clubProfiles,
  rooms,
  roomParticipants,
  gameResults,
  contentPacks,
};

export type ClubProfileRow = typeof clubProfiles.$inferSelect;
export type ClubProfileInsert = typeof clubProfiles.$inferInsert;

export type RoomRow = typeof rooms.$inferSelect;
export type RoomInsert = typeof rooms.$inferInsert;

export type RoomParticipantRow = typeof roomParticipants.$inferSelect;
export type RoomParticipantInsert = typeof roomParticipants.$inferInsert;

export type GameResultRow = typeof gameResults.$inferSelect;
export type GameResultInsert = typeof gameResults.$inferInsert;

export type ContentPackRow = typeof contentPacks.$inferSelect;
export type ContentPackInsert = typeof contentPacks.$inferInsert;
