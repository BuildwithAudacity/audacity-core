-- Audacity indexer schema. The chain is authoritative; every table here is a
-- rebuildable projection of contract events plus API-owned metadata.

CREATE TABLE IF NOT EXISTS pools (
    address TEXT PRIMARY KEY,
    config_json JSONB NOT NULL,
    asset TEXT NOT NULL,
    originator TEXT NOT NULL,
    created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
    id BIGINT PRIMARY KEY,
    pool TEXT NOT NULL REFERENCES pools(address),
    originator TEXT NOT NULL,
    seller_ref TEXT NOT NULL,
    shipper_id TEXT NOT NULL,
    invoice_number TEXT NOT NULL,
    face_value_local NUMERIC(38, 0) NOT NULL,
    fx_rate NUMERIC(38, 0) NOT NULL DEFAULT 0,
    face_value NUMERIC(38, 0) NOT NULL DEFAULT 0,
    issue_date BIGINT NOT NULL,
    due_date BIGINT NOT NULL,
    doc_hash TEXT NOT NULL,
    status TEXT NOT NULL,
    advance NUMERIC(38, 0) NOT NULL DEFAULT 0,
    repaid NUMERIC(38, 0) NOT NULL DEFAULT 0,
    updated_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS invoices_dedupe ON invoices (shipper_id, invoice_number, seller_ref);
CREATE INDEX IF NOT EXISTS invoices_originator ON invoices (originator, status);

CREATE TABLE IF NOT EXISTS whitelist_entries (
    pool TEXT NOT NULL REFERENCES pools(address),
    wallet TEXT NOT NULL,
    allowed BOOLEAN NOT NULL,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (pool, wallet)
);

CREATE TABLE IF NOT EXISTS requests (
    id BIGINT PRIMARY KEY,
    pool TEXT NOT NULL REFERENCES pools(address),
    wallet TEXT NOT NULL,
    tranche TEXT NOT NULL,
    kind TEXT NOT NULL,
    amount NUMERIC(38, 0) NOT NULL,
    filled NUMERIC(38, 0) NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    day BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS positions (
    pool TEXT NOT NULL REFERENCES pools(address),
    wallet TEXT NOT NULL,
    tranche TEXT NOT NULL,
    shares NUMERIC(38, 0) NOT NULL,
    PRIMARY KEY (pool, wallet, tranche)
);

CREATE TABLE IF NOT EXISTS epochs (
    pool TEXT NOT NULL REFERENCES pools(address),
    epoch BIGINT NOT NULL,
    day BIGINT NOT NULL,
    cash NUMERIC(38, 0) NOT NULL,
    pool_value NUMERIC(38, 0) NOT NULL,
    senior_value NUMERIC(38, 0) NOT NULL,
    junior_value NUMERIC(38, 0) NOT NULL,
    senior_price NUMERIC(38, 0) NOT NULL,
    junior_price NUMERIC(38, 0) NOT NULL,
    PRIMARY KEY (pool, epoch)
);

CREATE TABLE IF NOT EXISTS events (
    seq BIGSERIAL PRIMARY KEY,
    ledger BIGINT NOT NULL,
    tx_hash TEXT NOT NULL,
    contract TEXT NOT NULL,
    name TEXT NOT NULL,
    payload_json JSONB NOT NULL,
    UNIQUE (ledger, tx_hash, contract, name)
);
CREATE INDEX IF NOT EXISTS events_ledger ON events (ledger);

-- API-owned data. KYC documents never enter this database.
CREATE TABLE IF NOT EXISTS kyc_records (
    wallet TEXT PRIMARY KEY,
    status TEXT NOT NULL,
    provider_ref TEXT,
    updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
    id BIGSERIAL PRIMARY KEY,
    invoice_id BIGINT NOT NULL REFERENCES invoices(id),
    object_key TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    mime TEXT NOT NULL,
    uploaded_by TEXT NOT NULL,
    created_at BIGINT NOT NULL
);
