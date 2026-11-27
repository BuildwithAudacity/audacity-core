# Audit freeze

Tag: `audit-freeze-2026-11-27`. No source changes are planned after this point; audit findings will be handled in a separate follow-up branch.

## In scope

- `contracts/` — five Rust crates: `shared`, `pool_factory`, `tranche_vault`, `invoice_registry`, `pool`.
- Build config: `contracts/Cargo.toml`, per-crate Cargo manifests, `rust-toolchain.toml`, `contracts/Cargo.lock`.
- Domain rules: rounding, epochs, waterfall, tranche valuation, allowlist, roles, upgrade/migration.

## Out of scope

- `services/` (indexer, API, keeper), `apps/` (four Next.js apps), `packages/ui`.
- External KYC/document providers and the local/testnet infrastructure.
- Frontend wallet integration (`@stellar/varial-sdk`).

## Version pins

| Item | Version |
| --- | --- |
| Rust | 1.93.0 |
| `soroban-sdk` | 29.0.1 (mainnet-recommended for Protocol 30; SDK 30 not yet audited) |
| Stellar CLI | 30.0.1 |
| Target | `wasm32v1-none` |

## Frozen wasm artifacts

SHA-256 of `contracts/target/wasm32v1-none/release/*.wasm` at freeze time:

| Artifact | SHA-256 |
| --- | --- |
| `pool.wasm` | `bc1004bb1be78b1ad0c2b19e82c849999cbda221dc332656df2d43d03c4ec223` |
| `tranche_vault.wasm` | `a01410ff11fd929936f9a5db7aaa8e7a442f481e4a22cd838e2ac57d84f57ac7` |
| `invoice_registry.wasm` | `394b5b913b55f7dd89b769dd40999f387269a2173589db45c701b677c7bc1366` |
| `pool_factory.wasm` | `4c507ed19b095bab4cda7d007e4dccb8f84af79348289aa5a58afa9818aac145` |

Note: the testnet deployment used earlier hashes recorded in `infra/env/.env.testnet.example`; the freeze hashes above include the upgrade/migration functions added after that deployment.

## Evidence index

- `audit/CONTRACTS.md` — function and auth surface.
- `audit/INVARIANTS.md` — 16 invariants and where each is tested.
- `audit/TEST-EVIDENCE.md` — commands and results.
- `demo/differential/expected.json` — model/contract differential fixture.
- `demo/acceptance-sheet.csv` — independent spreadsheet reconciliation.
- `demo/dry-run.log` — recorded testnet run.
- `docs/UPGRADE.md` — upgrade/migration test.
- `docs/ACCEPTANCE.md` — all nine criteria status.

## Open items for the auditor

- Review the decision to implement share math and SEP-41 behaviour locally rather than depend on OpenZeppelin Stellar Contracts (D6).
- Review the FX shortfall order (D1): seller holdback → fees → pool income → principal.
- Review fee/holdback recipient addresses as deployment configuration.
- Confirm the migration hook is sufficient for a real storage schema change, not just version stamping.
