# Soroban contracts

Rust workspace for the four contracts plus shared math/types. No implementation yet — see [docs/TASK-BREAKDOWN.md](../docs/TASK-BREAKDOWN.md) phase 1 and [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) §3.

| Crate | Purpose |
| --- | --- |
| `shared` | i128 amount math, rounding, config types, error codes |
| `pool_factory` | supported assets, stored wasm hashes, deploys pools and vaults |
| `pool` | cash, epochs, request queues, funding, waterfall, tranche valuation |
| `tranche_vault` | SEP-41 shares with transfer allowlist; mint/burn only by pool |
| `invoice_registry` | global invoice records, duplicate checks, status, stats |

Build/test (once implemented):

```sh
cargo test --manifest-path contracts/Cargo.toml
cargo build --release --target wasm32v1-none --manifest-path contracts/Cargo.toml
```
