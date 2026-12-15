-- Add dynamic 1-20 skill rating & campaign progression columns
ALTER TABLE players ADD COLUMN skill_rating REAL NOT NULL DEFAULT 6.0;
ALTER TABLE players ADD COLUMN peak_skill_level INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN campaign_stage INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN diagnostic_done INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN title_badge TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_players_peak ON players (peak_skill_level DESC, campaign_stage DESC, total_score DESC);

ALTER TABLE match_records ADD COLUMN mode TEXT NOT NULL DEFAULT 'free';
ALTER TABLE match_records ADD COLUMN ai_level INTEGER NOT NULL DEFAULT 9;
ALTER TABLE match_records ADD COLUMN campaign_stage INTEGER NOT NULL DEFAULT 0;
