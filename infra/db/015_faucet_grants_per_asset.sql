-- Allow one capped testnet faucet grant per (wallet, asset) so testers can
-- mint both Mock USDT (Freight Pool I) and TESTUSD (Second Asset Pool II).
ALTER TABLE faucet_grants
  ADD COLUMN IF NOT EXISTS asset TEXT NOT NULL DEFAULT 'CCKRP4L4UZV6ZHV7K3IJF6M2WQZKMOZS7OMCQFGT42CIETAOTEINL5S4';

ALTER TABLE faucet_grants DROP CONSTRAINT IF EXISTS faucet_grants_pkey;
ALTER TABLE faucet_grants ADD PRIMARY KEY (wallet, asset);
