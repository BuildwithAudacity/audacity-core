-- Maps deployed pools to the originator they belong to. The pool contract
-- already enforces a single originator per pool; this table lets the apps
-- resolve the right pool after an originator connects their wallet.

CREATE TABLE IF NOT EXISTS pool_originators (
    pool       TEXT PRIMARY KEY REFERENCES pools(address),
    originator TEXT NOT NULL,
    assigned_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS pool_originators_originator_idx
    ON pool_originators (originator);
