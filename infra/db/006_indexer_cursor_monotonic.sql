-- Cron invocations can overlap. An older run finishing after a newer one must
-- never move the consumed-ledger cursor backwards: that would make the indexer
-- re-read the same ledgers and lag bounce instead of draining.
-- The application also uses GREATEST() in setConsumedLedger(); this trigger is
-- the second line of defence and covers Workers still running an older version.

CREATE OR REPLACE FUNCTION indexer_cursor_monotonic() RETURNS trigger AS $$
BEGIN
  IF NEW.consumed_ledger < OLD.consumed_ledger THEN
    NEW.consumed_ledger := OLD.consumed_ledger;
    NEW.updated_at := OLD.updated_at;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS indexer_cursor_monotonic ON indexer_state;
CREATE TRIGGER indexer_cursor_monotonic
  BEFORE UPDATE ON indexer_state
  FOR EACH ROW EXECUTE FUNCTION indexer_cursor_monotonic();
