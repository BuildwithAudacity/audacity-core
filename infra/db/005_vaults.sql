-- Vault contracts do not expose their owning pool, but a vault mint/burn and
-- the pool's epoch_closed are emitted in the same transaction. Derive the map
-- from events, then apply each vault event exactly once.
CREATE TABLE IF NOT EXISTS vaults (
  address TEXT PRIMARY KEY,
  pool TEXT NOT NULL,
  tranche TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vault_events (
  id TEXT PRIMARY KEY,
  pool TEXT NOT NULL,
  wallet TEXT NOT NULL,
  tranche TEXT NOT NULL,
  kind TEXT NOT NULL,
  amount NUMERIC(38, 0) NOT NULL
);
