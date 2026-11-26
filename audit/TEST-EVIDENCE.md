# Test evidence

All commands were run from the repository root. Results below are from the commit prepared for audit (`7593f46`).

## Contract suite

```sh
cd contracts
stellar contract build          # 5 wasm artifacts
cargo test --all                # 14 tests
cargo clippy --all -- -D warnings
```

| Crate | Tests | Coverage |
| --- | --- | --- |
| `shared` | 2 | rounding, invalid inputs |
| `tranche_vault` | 2 | allowlist enforcement, mint/burn/transfer |
| `invoice_registry` | 2 | register/verify/stats, global duplicate rejection |
| `pool_factory` | 3 | asset role checks, non-admin rejection, two-pool deployment from stored wasm |
| `pool` | 5 | full cycle with token-balance assertions, default/recovery, pause semantics, 12-round randomized invariant run, model differential |

## Reference model and differential

```sh
node --test packages/shared/test/reference.test.ts            # 11 tests
node packages/shared/src/reference/differential.ts            # regenerates demo/differential/expected.json
git diff --exit-code demo/differential/expected.json          # fixture must be stable
cargo test --manifest-path contracts/Cargo.toml -p pool       # includes differential test
```

The shared scenario is `demo/scenarios/differential.json`. The model and the contract independently execute the same operations and agree exactly on:

- 3 epoch snapshots (pool/cash/tranche values, prices, supplies),
- 4 invoice records (status, advance, principal, income, fees, holdback, write-down).

## Offchain services

```sh
node --test services/indexer/test/projection.test.ts
node --test services/api/test/api.test.ts
node --test services/keeper/test/keeper.test.ts
```

Three test files, 3 tests total: projection idempotency/rebuild equivalence, API reads/webhook/document hashes, keeper late/default thresholds. Live local RPC ingestion also succeeded (`node services/indexer/src/main.ts once` ingested 8 events).

## Builds

```sh
pnpm build     # all workspace packages and 4 Next.js apps
```

## Not included

- External audit findings.
- Testnet dry-run transaction hashes and ledger ranges.
- Independent spreadsheet reconciliation.
- Upgrade/storage migration test.
