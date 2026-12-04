-- Real functional gaps schema additions:
-- 1. Real document bytes & metadata on documents (with R2-ready object_key fallback)
-- 2. Persisted haulage companies (carriers) directory per originator
-- 3. Persisted ops settings (e.g., FX pause flag)
-- 4. Persisted investor notification preferences & optional email

ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS doc_type TEXT,
    ADD COLUMN IF NOT EXISTS filename TEXT,
    ADD COLUMN IF NOT EXISTS size_bytes BIGINT,
    ADD COLUMN IF NOT EXISTS content_bytes BYTEA;

CREATE INDEX IF NOT EXISTS documents_invoice_idx ON documents (invoice_id);
CREATE INDEX IF NOT EXISTS documents_sha256_idx ON documents (sha256);

-- Keep the BIGSERIAL sequence ahead of any seeded/restored document IDs.
SELECT setval(
    pg_get_serial_sequence('documents', 'id'),
    COALESCE((SELECT MAX(id) FROM documents), 0) + 1,
    false
);

CREATE TABLE IF NOT EXISTS carriers (
    id BIGSERIAL PRIMARY KEY,
    originator TEXT NOT NULL,
    name TEXT NOT NULL,
    rc_number TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    trucks INTEGER NOT NULL DEFAULT 0,
    phone TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    UNIQUE (originator, name)
);
CREATE INDEX IF NOT EXISTS carriers_originator_idx ON carriers (originator);

CREATE TABLE IF NOT EXISTS ops_settings (
    key TEXT PRIMARY KEY,
    value_json JSONB NOT NULL,
    updated_by TEXT,
    updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS notification_prefs (
    wallet TEXT PRIMARY KEY,
    email TEXT NOT NULL DEFAULT '',
    prefs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at BIGINT NOT NULL
);
