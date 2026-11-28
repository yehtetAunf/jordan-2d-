CREATE TABLE IF NOT EXISTS simulation_results (
 result_date TEXT NOT NULL, round_number INTEGER NOT NULL,
 result_time TEXT NOT NULL, result_number TEXT NOT NULL,
 set_value TEXT NOT NULL, market_value TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('draft','scheduled','published')),
 publish_at TEXT NOT NULL,
 PRIMARY KEY(result_date,round_number)
);
