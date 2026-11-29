-- Tracks how far the indexer has actually read, separately from event data.
-- A quiet stretch with no events still advances this position.
CREATE TABLE IF NOT EXISTS indexer_state (
  id INTEGER PRIMARY KEY,
  consumed_ledger BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL DEFAULT 0
);

INSERT INTO indexer_state (id, consumed_ledger, updated_at)
VALUES (1, 0, 0)
ON CONFLICT (id) DO NOTHING;
