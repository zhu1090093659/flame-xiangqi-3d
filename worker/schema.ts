export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS players (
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
    skill_rating REAL NOT NULL DEFAULT 6.0,
    peak_skill_level INTEGER NOT NULL DEFAULT 0,
    campaign_stage INTEGER NOT NULL DEFAULT 0,
    diagnostic_done INTEGER NOT NULL DEFAULT 0,
    title_badge TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_players_score ON players (total_score DESC, play_seconds DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_players_time ON players (play_seconds DESC, total_score DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_players_seen ON players (last_seen_at DESC)`,
  `CREATE TABLE IF NOT EXISTS match_records (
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
    mode TEXT NOT NULL DEFAULT 'free',
    ai_level INTEGER NOT NULL DEFAULT 9,
    campaign_stage INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_matches_player ON match_records (player_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS feedback_posts (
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
  )`,
  `CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback_posts (is_hidden, created_at DESC)`,
];

export const PLAYER_COLUMN_MIGRATIONS: readonly { column: string; sql: string }[] = [
  { column: 'skill_rating', sql: 'ALTER TABLE players ADD COLUMN skill_rating REAL NOT NULL DEFAULT 6.0' },
  { column: 'peak_skill_level', sql: 'ALTER TABLE players ADD COLUMN peak_skill_level INTEGER NOT NULL DEFAULT 0' },
  { column: 'campaign_stage', sql: 'ALTER TABLE players ADD COLUMN campaign_stage INTEGER NOT NULL DEFAULT 0' },
  { column: 'diagnostic_done', sql: 'ALTER TABLE players ADD COLUMN diagnostic_done INTEGER NOT NULL DEFAULT 0' },
  { column: 'title_badge', sql: "ALTER TABLE players ADD COLUMN title_badge TEXT NOT NULL DEFAULT ''" },
];

export const MATCH_COLUMN_MIGRATIONS: readonly { column: string; sql: string }[] = [
  { column: 'mode', sql: "ALTER TABLE match_records ADD COLUMN mode TEXT NOT NULL DEFAULT 'free'" },
  { column: 'ai_level', sql: 'ALTER TABLE match_records ADD COLUMN ai_level INTEGER NOT NULL DEFAULT 9' },
  { column: 'campaign_stage', sql: 'ALTER TABLE match_records ADD COLUMN campaign_stage INTEGER NOT NULL DEFAULT 0' },
];

export const POST_MIGRATION_INDEX_STATEMENTS: readonly string[] = [
  `CREATE INDEX IF NOT EXISTS idx_players_peak ON players (peak_skill_level DESC, campaign_stage DESC, total_score DESC)`,
];
