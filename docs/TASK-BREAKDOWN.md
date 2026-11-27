# Task breakdown

Ordered by dependency. Sizes: S (hours), M (a day or two), L (a week+). Everything below is **planned, not started**.

## Phase 0 — Foundation (S–M)

- [x] P0.1 Install and pin toolchain: `stellar` CLI 30.0.1, Apple `container` CLI, Postgres 16, Rust 1.93 + `wasm32v1-none`; see [PHASE0.md](./PHASE0.md).
- [x] P0.2 Verify OpenZeppelin Stellar Contracts version and vault module API against the pinned Soroban SDK; decided to own the share math (D6). **Unblocked contract work.**
- [x] P0.3 Local chain via `stellar container start local --engine apple-container`; `infra/docker-compose.yml` retained as the Docker alternative; env templates in `infra/env/`.
- [x] P0.4 Root tooling: pnpm workspace lockfile, TypeScript base config, CI skeleton with stellar-cli action, `scripts/dev-up.sh`.
- [x] P0.5 Confirmed D1 (FX risk), D3 (testnet assets) and D5 (testnet 2-of-3 signers) in [DECISIONS.md](./DECISIONS.md). D2 (KYC provider) is deferred to the Phase 2 gate.

**Exit:** contracts can be built locally and deployed to Quickstart; one `hello` transaction signs and submits.

### Decision gate at start of Phase 0

Confirm D1 (FX risk), D3 (testnet asset), D5 (multisig signers) and D6 (vault module) in [DECISIONS.md](./DECISIONS.md). D6 blocks P1a; D1 blocks the economics tests. Multi-pool capability is confirmed as in scope (option A in [MULTI-POOL-RATIONALE.md](./MULTI-POOL-RATIONALE.md)), and the reference model is upgraded to multi-pool before P1a begins.

## Phase 1a — Contract foundations (M)

- [x] P1a.1 `shared`: amount math, i128 rounding, config types, error codes, event schema (P1.9 folded in here).
- [x] P1a.2 `tranche_vault`: SEP-41 token, allowlist, mint/burn restricted to pool.
- [x] P1a.3 `invoice_registry`: register/verify, global duplicate key, status, stats.
- [x] P1a.4 `pool_factory`: supported assets, wasm hashes, deploy pool + two vaults, pool list.
- [x] P1a.5 Unit tests for each of the above, including failure paths and cross-pool duplicate rejection.

**Exit:** four foundational contracts build (all wasm artifacts produced); 8 contract unit tests pass; clippy clean with `-D warnings`. Factory deployment is implemented but its end-to-end test waits for the P1b pool contract's wasm.

## Phase 1b — Pool, epochs and accounting (L) — highest risk

- [x] P1b.1 `pool` state, config and roles: per-pool parameters, whitelist, pause, admin/ops/keeper separation.
- [x] P1b.2 Request queues: deposit/withdraw requests, cancellation, epoch-close settlement with partial fills and rollover.
- [x] P1b.3 Funding: eligibility, shipper approval, tenor, concentration cap, minimum junior ratio.
- [x] P1b.4 Waterfall, income accrual, late/default write-downs and recovery.
- [x] P1b.5 Property/invariant tests: a deterministic 12-round randomized sequence checks value sums, non-negative prices/supplies and cash invariants after every operation.
- [x] P1b.6 Differential test: `demo/scenarios/differential.json` is executed by both the TS reference model and the Rust contract test; all epoch snapshots and invoice economics match exactly. CI regenerates the fixture and fails on drift.

**Exit:** 13 Rust contract tests pass; clippy clean with `-D warnings`; all five wasm artifacts build; model and contract agree on every snapshot and invoice in the differential scenario. P1b is complete.

Carried forward: SEP-41 token movement and the two-pool factory deployment end-to-end test are exercised in the acceptance phase, not in the P1b unit suite.

### Audit engagement (starts here, completes in Phase 4)

Engage the external auditor once P1b stabilises, not at the end of Phase 4. Findings are fixed during P2/P3 so the audit cannot become a terminal blocker. Phase 4 still owns the final audit-completion gate.

### Decision gate at start of Phase 2

Confirm D2 (KYC provider). The API can be built behind a provider adapter, but the webhook shape and app integration cannot be finalised until this is chosen.

### Visible demo checkpoint

Land `apps/public` against P2 read models and show the track record from real indexed data. This is the first externally demonstrable milestone.

## Phase 2 — Offchain core (M–L)

- [x] P2.1 Postgres schema + migration in `infra/db/001_init.sql`, matching [ARCHITECTURE.md](./ARCHITECTURE.md) §5.
- [x] P2.2 `indexer`: RPC event ingestion, XDR decoder, idempotent projection, `rebuild` and `once` commands. Verified against the live local chain.
- [x] P2.3 `api`: read endpoints, provider-neutral KYC webhook (D2), document SHA-256 registration, unsigned XDR builder, signed-XDR submit.
- [x] P2.4 `keeper`: late/default detection, ops alerts and unsigned `extend_ttls` XDR requests for every active pool.
- [x] P2.5 AuthZ: webhook secret, no signing keys in the backend, unsigned XDR built from a public source only.
- [x] P2.6 Replay check: synthetic rebuild-equivalence test passes and `replay:check -- <pool>` compares indexed epochs with the model fixture after a dry run.
- [ ] P2.7 Fix audit findings raised on the P1b contracts (audit engagement is still a user decision).

**Exit (current):** schema applied locally; indexer, API and keeper tests pass; live local-chain ingestion works. **Still required to close P2:** live replay equivalence, TTL bump transaction, audit findings.

## Phase 3 — Apps (M)

- [x] P3.1 `packages/ui` shared components, Varial wallet provider (`@stellar/varial-sdk`) and unsigned-XDR action helper. `packages/sdk` remains a placeholder.
- [x] P3.2 `apps/admin`: ops queue, batch whitelist/unwhitelist, pause, epoch close, late/default and repayment actions. Per-pool parameter editing remains a manual transaction.
- [x] P3.3 `apps/originator`: invoice list, document SHA-256 registration, onchain register and fund actions.
- [x] P3.4 `apps/investor`: KYC check, epoch history, deposit/withdraw/cancel request actions.
- [x] P3.5 `apps/public`: Next.js 16 track-record page reading pools and invoices from the API, no login. Verified rendering live indexed data on http://localhost:3000.
- [ ] P3.6 E2E tests with a mocked wallet against testnet fixtures.
- [ ] P3.7 Close remaining audit findings surfaced during P2/P3.

**Exit:** all eight core flows are operable through the apps; public track-record checkpoint is live.

## Phase 4 — Acceptance and mainnet readiness (M)

- [x] P4.0 SEP-41 token movement: deposits into the pool, advances to the seller payout, repayments from ops, fee/holdback payouts and withdrawals all transfer real token units. Covered by token-balance assertions and the differential test.

- [ ] P4.1 Spreadsheet template and formulas defined in [SPREADSHEET-TEMPLATE.md](./SPREADSHEET-TEMPLATE.md); the independent sheet must still be filled from the dry run.
- [ ] P4.2 Recorded testnet dry run covering all nine acceptance criteria in [PRD](./PRD.md).
- [ ] P4.3 Compare onchain values to spreadsheet; investigate any drift.
- [ ] P4.4 Monitoring/alerts: keeper alert sink, API health and failed-transaction logging exist; a production alerting pipeline is not yet configured.
- [ ] P4.5 Mainnet-readiness checklist: config externalized, upgrade path + storage migration tested on testnet (`docs/UPGRADE.md`), keys stored outside dev laptops, external audit **closed** (engagement started after P1b). Final audit-fixed upgrade re-test still pending.

**Exit:** MVP accepted per PRD; mainnet is config change + audit, not a rewrite.

## Suggested first slice (to make progress visible early)

P0.1 → P0.2 → reference-model multi-pool upgrade → P1a.1–4 → P1b.1–4 (fund/repay/epoch subset) → P1b.5–6 → audit engagement → P2.2 + P2.3 (read-only) → P3.5 public page checkpoint.

This produces a working, testable accounting core, an early audit, and a public track-record view before KYC, multisig and full app UX are in place.

## Dependency notes

- P1a depends on the Phase 0 decision gate (D6 blocks the vault work; the multi-pool model upgrade must be complete).
- P1b depends on P0.2 and all of P1a.
- The audit is engaged at the P1b exit; findings are fixed in P2.7 and P3.7, with final closure in P4.5.
- P2.2 depends on the event schema fixed in P1a.1.
- P2.3 tx builders depend on the P1a/P1b function signatures.
- P2 gate: D2 must be chosen before the KYC webhook is finalised.
- P3 apps depend on P2.3 endpoints; the public page checkpoint needs only the P2 read models.
- P4.2 depends on everything before it.
