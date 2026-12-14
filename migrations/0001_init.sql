-- WoW: Forever roster schema.
-- day_of_week is 0 = Monday through 6 = Sunday.
-- start_min / end_min are minutes from midnight in America/Denver (Mountain Time),
-- on a 30-minute grid from 18:00 (1080) through 23:00 (1380). Null when status is No.

CREATE TABLE IF NOT EXISTS users (
  discord_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  global_name TEXT,
  avatar TEXT,
  is_officer INTEGER NOT NULL DEFAULT 0 CHECK (is_officer IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS raiders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_discord_id TEXT NOT NULL REFERENCES users(discord_id),
  character_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  class_name TEXT NOT NULL,
  primary_role TEXT NOT NULL,
  preferred_spec TEXT NOT NULL,
  off_spec TEXT,
  spec_notes TEXT,
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 60),
  time_zone TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS raider_availability (
  raider_id INTEGER NOT NULL REFERENCES raiders(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  status TEXT NOT NULL CHECK (status IN ('Yes', 'Maybe', 'No')),
  start_min INTEGER,
  end_min INTEGER,
  PRIMARY KEY (raider_id, day_of_week)
);

CREATE TABLE IF NOT EXISTS guild_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_raiders_owner ON raiders(owner_discord_id);

INSERT OR IGNORE INTO guild_settings (key, value, updated_by, updated_at)
VALUES ('banner_title', 'WoW: Forever', NULL, '1970-01-01T00:00:00.000Z');
