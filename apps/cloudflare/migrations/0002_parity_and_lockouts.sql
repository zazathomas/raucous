-- Raucous D1 Migration 0002: PIN lockouts + rooms schema parity with SQLite.
-- Additive only; safe for existing D1 databases.

ALTER TABLE club_profiles ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE club_profiles ADD COLUMN locked_until INTEGER;

ALTER TABLE rooms ADD COLUMN host_participant_id TEXT;
ALTER TABLE rooms ADD COLUMN reaction_audio_mode TEXT NOT NULL DEFAULT 'tv_only';
