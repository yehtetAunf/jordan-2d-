CREATE TABLE IF NOT EXISTS viewer_sessions (id TEXT PRIMARY KEY, last_seen INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS viewer_sessions_last_seen ON viewer_sessions(last_seen);
