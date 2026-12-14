-- Initial schema for flame-xiangqi-3d leaderboard & community feedback
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  nickname TEXT NOT NULL,
  custom_name INTEGER NOT NULL DEFAULT 0,
  total_score INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  play_seconds INTEGER NOT NULL DEFAULT 0,
  games_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  moves_made INTEGER NOT NULL DEFAULT 0,
  captures_made INTEGER NOT NULL DEFAULT 0,
  favorite_side TEXT NOT NULL DEFAULT 'red',
  last_difficulty TEXT NOT NULL DEFAULT 'normal',
  region TEXT NOT NULL DEFAULT '',
  device_type TEXT NOT NULL DEFAULT 'desktop',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_players_score ON players (total_score DESC, play_seconds DESC);
CREATE INDEX IF NOT EXISTS idx_players_time ON players (play_seconds DESC, total_score DESC);
CREATE INDEX IF NOT EXISTS idx_players_seen ON players (last_seen_at DESC);

CREATE TABLE IF NOT EXISTS match_records (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  side TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  result TEXT NOT NULL,
  reason TEXT NOT NULL,
  turns INTEGER NOT NULL,
  player_moves INTEGER NOT NULL,
  captures INTEGER NOT NULL,
  remaining_lp INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL,
  score_awarded INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_matches_player ON match_records (player_id, created_at DESC);

CREATE TABLE IF NOT EXISTS feedback_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  nickname_snapshot TEXT NOT NULL,
  player_score_snapshot INTEGER NOT NULL DEFAULT 0,
  player_seconds_snapshot INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  context_json TEXT NOT NULL DEFAULT '{}',
  author_reply TEXT,
  replied_at INTEGER,
  is_hidden INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback_posts (is_hidden, created_at DESC);
