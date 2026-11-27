# Contract upgrade and storage migration

All five contracts expose:

- `storage_version() -> u32` — current schema version (starts at 1),
- `upgrade(new_wasm: BytesN<32>)` — admin-only Wasm replacement,
- `migrate(to_version: u32)` — admin-only, rejects stale or equal versions and records the new version.

Authority: `pool`/vault use their owning admin or pool; `invoice_registry` and `pool_factory` use their stored admin. On testnet the admin is the 2-of-3 account `GBSRDFQ7…SBBAG`, so both upgrade and migration need two signer keys.

## Testnet verification

A fresh pool `CCJI6YFM…ZOKIBEZ7WC7` was deployed via `factory-v3` (`CA7TKWQ5…X5NT3A`) with the upgradeable wasm hash `bc1004bb…c4ec223`.

```
before migration:       storage_version = 1
upgrade (2 signatures): tx f7a0182dfbba6ac4c030870377bf9755eba6c5d580188a4e9cb99f49dbf40adc
migrate to 2 (2 sigs):  tx 89859a708580d873b21ae7b903f4c540c6c978632dbd8ab8a1b6892cea14c56d
after migration:        storage_version = 2
migrate to 1 again:     rejected (stale version)
```

The unit test `upgrade_and_migration_check_version` covers the same sequence locally.

## Two-signature command shape

```sh
TX=$(stellar contract invoke --contract-id <pool> --source-account <multisig> \
  --network testnet --inclusion-fee 10000 --build-only -- migrate --to_version 2)
TX=$(printf '%s' "$TX" | stellar tx simulate --source-account <multisig> --network testnet | tail -1)
TX=$(printf '%s' "$TX" | stellar tx sign --sign-with-key admin-a --network testnet)
TX=$(printf '%s' "$TX" | stellar tx sign --sign-with-key admin-b --network testnet)
printf '%s' "$TX" | stellar tx send --network testnet
```

## Registry event payload fix (testnet)

The registry currently deployed on testnet (`CBZPY2NZ…VUI7`) was built before `upgrade`/`migrate` were added, so its spec has no `upgrade` function. A corrected `invoice_registry` wasm containing full register/verify event payloads was built and uploaded (`814f57e4…30b15b`, tx `7fdd00b0…db38`) but **cannot be installed in place**. It must be deployed as a new registry with pools/factory repointed and state migrated. Until then, the indexer hydrates missing event fields from `get_invoice`, and `pnpm --filter @audacity/indexer backfill:invoices` refreshes all indexed invoices from contract state. Future deployments should use the event-carrying wasm.

## Mainnet gate

Before mainnet, repeat this against the final audit-fixed wasm and document the exact storage transformation for any schema change. The current `migrate` records the version marker; a future schema change must add its own data rewrite before setting the new version.
