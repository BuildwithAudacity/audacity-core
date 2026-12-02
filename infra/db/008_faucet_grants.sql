-- One capped testnet mock-USDT grant per wallet. Testnet only.
CREATE TABLE IF NOT EXISTS faucet_grants (
    wallet TEXT PRIMARY KEY,
    amount TEXT NOT NULL,
    created_at BIGINT NOT NULL
);
