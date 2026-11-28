-- Performance indexes for the sports/fixtures pages.
-- Without idx_markets_fixture_id, the "withMarkets=true" fixtures query hash-joins
-- every market (469k rows) and every odd (~1M rows) on each request (~4.7s in Postgres).
-- With these indexes the same query completes in ~1ms.
-- Apply after restoring a dump: psql "$DATABASE_URL" -f migrations/v5-performance.sql

CREATE INDEX IF NOT EXISTS idx_fixtures_start_time ON fixtures (start_time);
CREATE INDEX IF NOT EXISTS idx_fixtures_status_start_time ON fixtures (status, start_time);
CREATE INDEX IF NOT EXISTS idx_fixtures_league_id ON fixtures (league_id);
CREATE INDEX IF NOT EXISTS idx_markets_fixture_id ON markets (fixture_id);
CREATE INDEX IF NOT EXISTS idx_odds_market_id ON odds (market_id);
