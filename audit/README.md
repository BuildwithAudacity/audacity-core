# Audit package — Audacity Receivables MVP

Status: prepared for auditor engagement. No external audit has been performed yet.

## Scope

Five Rust crates under `contracts/`, built with `soroban-sdk = 29.0.1` and `stellar-cli 30.0.1`:

| Crate | Purpose |
| --- | --- |
| `shared` | i128 math, rounding, config validation, errors, domain types |
| `pool_factory` | supported assets, stored wasm hashes, deploys pool + two vaults |
| `tranche_vault` | SEP-41-style shares, transfer allowlist, pool-only mint/burn |
| `invoice_registry` | global duplicate detection, invoice status, originator stats |
| `pool` | cash, epochs, request queues, funding, waterfall, loss allocation, real token transfers |

Out of scope for this package: TypeScript offchain services, Next.js apps, and the external KYC/document providers. They are documented in `docs/PHASE2.md` and `docs/PHASE3.md` for context.

## Freeze

The audited snapshot is tagged `audit-freeze-2026-11-27`. See [FREEZE.md](./FREEZE.md) for artifact hashes, scope and open review items.

## Documents

- [CONTRACTS.md](./CONTRACTS.md) — function/auth/event surface for each contract.
- [INVARIANTS.md](./INVARIANTS.md) — accounting properties and where they are enforced and tested.
- [TEST-EVIDENCE.md](./TEST-EVIDENCE.md) — commands, results and the differential harness.

## Decisions relevant to the audit

- **D6:** no OpenZeppelin dependency. Share math, roles, pausing and SEP-41 token behaviour are implemented locally, guided by OZ's published formulas. Rationale: OZ v0.8.0 pins SDK 28, which no longer receives security fixes; its vault is synchronous ERC-4626 and does not fit two tranche vaults over one pool.
- **SDK pin:** 29.0.1, the mainnet-recommended SDK for Protocol 30. SDK 30 is not yet audited.
- **D1:** FX shortfall order is seller holdback → fees → pool income → principal.

## Known limitations to highlight to the auditor

- Admin parameter changes are exposed as `set_params` but not yet wired into the admin UI.
- Contract upgrade path and storage migration are implemented and tested on testnet (`docs/UPGRADE.md`), but must be repeated with the final audit-fixed wasm.
- Production multisig keys are out of scope; testnet uses three test-only identities.
- No external monitoring/alerting pipeline yet; keeper alerts go to stdout.
- The pool holds real SEP-41 token units, but fee/holdback recipient addresses are configuration fields that must be set correctly at deployment.
