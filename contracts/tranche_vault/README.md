# tranche_vault

Two instances per pool (senior and junior). SEP-41 fungible shares with a transfer allowlist; only the owning `pool` may mint or burn. Planned in P1.2. Decision D6 in [docs/DECISIONS.md](../../docs/DECISIONS.md) covers whether to use the OpenZeppelin Stellar vault module or own the share math.
