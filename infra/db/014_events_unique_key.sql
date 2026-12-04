-- Allow multiple events with the same name in a single Soroban transaction
-- (e.g., multiple VaultMint / VaultBurn events inside one close_epoch tx).
ALTER TABLE events
    ADD COLUMN IF NOT EXISTS event_key TEXT;

UPDATE events
   SET event_key = md5(payload_json::text)
 WHERE event_key IS NULL;

ALTER TABLE events
    ALTER COLUMN event_key SET NOT NULL,
    ALTER COLUMN event_key SET DEFAULT '';

ALTER TABLE events
    DROP CONSTRAINT IF EXISTS events_ledger_tx_hash_contract_name_key;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
          FROM pg_constraint
         WHERE conname = 'events_ledger_tx_hash_contract_name_event_key_key'
    ) THEN
        ALTER TABLE events
            ADD CONSTRAINT events_ledger_tx_hash_contract_name_event_key_key
            UNIQUE (ledger, tx_hash, contract, name, event_key);
    END IF;
END $$;
