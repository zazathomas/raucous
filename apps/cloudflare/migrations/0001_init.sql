-- Raucous D1 Schema (Cloudflare Workers Free Plan compatible)
-- Mirrors apps/server/src/db/schema.ts for Club Profiles, All-Time Leaderboards, and Custom Packs.

CREATE TABLE IF NOT EXISTS club_profiles (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  avatar_icon TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  session_scoring_mode TEXT NOT NULL,
  room_teams_json TEXT,
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);

CREATE TABLE IF NOT EXISTS room_participants (
  id TEXT PRIMARY KEY,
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
CREATE INDEX IF NOT EXISTS room_participants_room_id_idx ON room_participants(room_id);
CREATE INDEX IF NOT EXISTS room_participants_club_profile_id_idx ON room_participants(club_profile_id);
CREATE UNIQUE INDEX IF NOT EXISTS room_participants_room_id_device_token_hash_idx
  ON room_participants(room_id, device_token_hash);

CREATE TABLE IF NOT EXISTS game_results (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  standings_json TEXT NOT NULL,
  summary TEXT,
  finished_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS game_results_room_id_idx ON game_results(room_id);
CREATE INDEX IF NOT EXISTS game_results_game_id_idx ON game_results(game_id);

CREATE TABLE IF NOT EXISTS content_packs (
  id TEXT PRIMARY KEY,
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
CREATE INDEX IF NOT EXISTS content_packs_game_id_idx ON content_packs(game_id);
