# Reference model (demo validation)

A chain-free implementation of the PRD's pool accounting. It is an **oracle for the Soroban contracts**, not a production service. It sits inside P1a.1 (shared math) and P1b.5–6 (invariant/scenario tests) of the agreed P1a/P1b split. No phase order or exit criteria changed beyond that split.

Multi-pool capability was added before Phase 1 (decision A in [MULTI-POOL-RATIONALE.md](./MULTI-POOL-RATIONALE.md)): a shared `InvoiceRegistry`, a `ReferenceFactory`, per-pool config/assets and originator isolation.

Code: `packages/shared/src/reference/` · Tests: `packages/shared/test/reference.test.ts`

## Differential harness

`demo/scenarios/differential.json` is a single scenario definition consumed by both implementations:

- `pnpm --filter @audacity/shared reference:differential` executes it against the model and writes `demo/differential/expected.json`.
- The Rust test `differential_test::contract_matches_reference_model` executes the same operations against the Soroban pool and compares every epoch snapshot and invoice field to that fixture.

This is the agreed alternative to making `epochs.csv` the specification: the CSV remains a derived artifact for the spreadsheet check, while the shared JSON scenario is the actual oracle. CI regenerates the fixture and fails if it drifts.

## Run

```sh
node --test packages/shared/test/reference.test.ts
node packages/shared/scripts/reference-demo.ts
```

Outputs:

- `demo/report.html` — self-contained visual report (open it in a browser; it was also opened in the Review pane)
- `demo/epochs.csv` — per-epoch values for the independent spreadsheet comparison in P4.1

## What to validate in the demo

1. **Full cycle** — 5 invoices across 3 shippers, one late, one default, recovery, withdrawal. Check that junior absorbs the write-down first and that share prices stay non-negative.
2. **FX shortfall** — same invoice repaid at 1500 vs 1725 NGN/USDT. The worse rate must reduce the seller holdback to zero before touching pool income or principal.
3. **Guardrails** — non-whitelisted deposit, duplicate invoice, wrong role, unapproved shipper, over-long tenor, pause semantics, junior below the 15% minimum.
4. **Invariant stress run** — deterministic sequence of fundings, partial repayments, epoch closes and a withdrawal, with invariants checked after every step.
5. **Multi-pool** — two pools in two assets from one factory, global duplicate rejection, originator isolation, per-pool advance rate and cycle length, asset removal affecting only new pools.

The report's **Value over epochs** chart shows pool value = senior + junior at every snapshot.

## Model rules

- `bigint` integer units, 7 decimals; round in the pool's favour.
- `A = F × advance rate` (down); `D = A × discount rate × days / 365`, accrued over the tenor.
- Waterfall: principal → income → servicing fee → protocol fee → seller holdback.
- `pool value = cash + outstanding advances + accrued income`; `junior = pool value − senior`; senior capped at pool value.
- Epoch close: accrue → write-downs → senior yield → price → settle deposits → settle withdrawals oldest-first with rollover.

## Simplifications (do not treat as final contract behaviour)

- FX rate is an integer number of naira per 1 USDT; production needs explicit scaling and an oracle policy.
- Factory deploys from config rather than stored wasm hashes; asset support is a set, not an onchain list with upgrade paths.
- KYC, document hashes and multisig are represented as roles/strings only — no provider integration or signatures.
- Late/default are applied explicitly by a `runKeeper()` call, not by a scheduled job.
- Deposit caps and concentration are enforced, but admin parameter-change bounds are not yet modelled.
- The independent spreadsheet required by the acceptance criteria must still be built separately (P4.1); `epochs.csv` is an input to it, not a replacement.

## Findings already surfaced by building this

Issues caught by the tests before any Rust code existed: fee deduction could drive the holdback negative on a short repayment; `postRecovery` was missing as a distinct entry point; and a withdrawal test needed funded advances to create a genuine free-cash shortfall. All are fixed and encoded as tests. Current state: 11 tests, 23 invariant checks, 5 scenarios, 0 failures.
