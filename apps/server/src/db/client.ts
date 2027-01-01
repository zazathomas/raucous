import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

import { schema } from "./schema.js";

export type Database = BetterSQLite3Database<typeof schema>;
export type SqliteDatabase = Database.Database;

export interface DatabaseHandle {
  db: Database;
  sqlite: SqliteDatabase;
  close: () => void;
}

/**
 * Idempotent DDL matching `schema.ts` exactly. Keeping this inline lets the
 * server boot on a fresh database without any separate migration step.
 */
const CREATE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS club_profiles (
  id TEXT PRIMARY KEY NOT NULL,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  avatar_icon TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  session_scoring_mode TEXT NOT NULL,
  host_participant_id TEXT,
  room_teams_json TEXT,
  reaction_audio_mode TEXT NOT NULL DEFAULT 'tv_only',
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);

CREATE TABLE IF NOT EXISTS room_participants (
  id TEXT PRIMARY KEY NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  device_token_hash TEXT NOT NULL,
  club_profile_id TEXT REFERENCES club_profiles(id) ON DELETE SET NULL,
  nickname TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  avatar_icon TEXT NOT NULL,
  is_gm INTEGER NOT NULL DEFAULT 0,
  gm_mode TEXT NOT NULL DEFAULT 'playing',
  session_points INTEGER NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  last_game_delta INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS game_results (
  id TEXT PRIMARY KEY NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  standings_json TEXT NOT NULL,
  summary TEXT,
  finished_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS content_packs (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  is_builtin INTEGER NOT NULL DEFAULT 0,
  author_profile_id TEXT REFERENCES club_profiles(id) ON DELETE SET NULL,
  author_name TEXT,
  items_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS room_participants_room_id_idx
  ON room_participants (room_id);

CREATE UNIQUE INDEX IF NOT EXISTS room_participants_room_id_device_token_hash_idx
  ON room_participants (room_id, device_token_hash);

CREATE INDEX IF NOT EXISTS game_results_room_id_idx
  ON game_results (room_id);

CREATE INDEX IF NOT EXISTS game_results_game_id_idx
  ON game_results (game_id);

CREATE INDEX IF NOT EXISTS content_packs_game_id_idx
  ON content_packs (game_id);
`;

export function createDatabase(dbPath: string): DatabaseHandle {
  const isMemory = dbPath === ":memory:" || dbPath === "";

  if (!isMemory) {
    const parent = dirname(dbPath);
    if (parent && parent !== ".") {
      mkdirSync(parent, { recursive: true });
    }
  }

  const sqlite = new Database(isMemory ? ":memory:" : dbPath);
  sqlite.pragma("foreign_keys = ON");
  if (!isMemory) {
    sqlite.pragma("journal_mode = WAL");
  }
  sqlite.exec(CREATE_TABLES_SQL);

  // Additive migrations for pre-existing SQLite databases.
  const roomCols = sqlite.prepare("PRAGMA table_info(rooms)").all() as Array<{ name: string }>;
  if (!roomCols.some((c) => c.name === "room_teams_json")) {
    sqlite.exec("ALTER TABLE rooms ADD COLUMN room_teams_json TEXT");
  }
  if (!roomCols.some((c) => c.name === "host_participant_id")) {
    sqlite.exec("ALTER TABLE rooms ADD COLUMN host_participant_id TEXT");
  }
  if (!roomCols.some((c) => c.name === "reaction_audio_mode")) {
    sqlite.exec(
      "ALTER TABLE rooms ADD COLUMN reaction_audio_mode TEXT NOT NULL DEFAULT 'tv_only'",
    );
  }
  if (!roomCols.some((c) => c.name === "closed_at")) {
    sqlite.exec("ALTER TABLE rooms ADD COLUMN closed_at INTEGER");
  }

  // Additive migrations for PIN brute-force lockout columns.
  const profileCols = sqlite.prepare("PRAGMA table_info(club_profiles)").all() as Array<{
    name: string;
  }>;
  if (!profileCols.some((c) => c.name === "failed_login_attempts")) {
    sqlite.exec(
      "ALTER TABLE club_profiles ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0",
    );
  }
  if (!profileCols.some((c) => c.name === "locked_until")) {
    sqlite.exec("ALTER TABLE club_profiles ADD COLUMN locked_until INTEGER");
  }

  // Additive migration for pre-existing SQLite databases lacking win_streak.
  const participantCols = sqlite.prepare("PRAGMA table_info(room_participants)").all() as Array<{
    name: string;
  }>;
  if (!participantCols.some((c) => c.name === "win_streak")) {
    sqlite.exec(
      "ALTER TABLE room_participants ADD COLUMN win_streak INTEGER NOT NULL DEFAULT 0",
    );
  }

  const db = drizzle(sqlite, { schema });

  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    if (sqlite.open) {
      sqlite.close();
    }
  };

  return { db, sqlite, close };
}
