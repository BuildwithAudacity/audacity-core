-- Safety net for the indexer fix: ignore raw events from contracts we do not
-- project. The indexer now filters at RPC as well; this guard protects the
-- database while an older Worker version is still deployed.

CREATE TABLE IF NOT EXISTS indexer_allowed_contracts (
    address TEXT PRIMARY KEY
);

CREATE OR REPLACE FUNCTION events_ignore_unrelated() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM indexer_allowed_contracts WHERE address = NEW.contract
    ) THEN
        RETURN NULL;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS events_ignore_unrelated ON events;
CREATE TRIGGER events_ignore_unrelated
    BEFORE INSERT ON events
    FOR EACH ROW EXECUTE FUNCTION events_ignore_unrelated();
