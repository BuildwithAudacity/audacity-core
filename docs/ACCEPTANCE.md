# Phase 4 — acceptance status

The MVP is accepted when all nine PRD criteria pass in one recorded testnet dry run.

| # | Criterion | Status | Evidence / gap |
| --- | --- | --- | --- |
| 1 | Two assets, two pools | **Deployed** | Two SAC assets and two pools exist on testnet (`docs/TESTNET-DEPLOYMENT.md`); still needs a recorded dry run with tx hashes. |
| 2 | KYC + batch whitelist + blocked wallet | **Done** | Testnet: KYC seeded via webhook, batch whitelist submitted, non-whitelisted deposit rejected (`Error(Contract,#103)`). |
| 3 | Deposits settle at epoch close | **Done** | Testnet epoch 1: 8,000,000 senior + 2,000,000 junior shares issued at price 1. |
| 4 | 5 invoices / 3 shippers, duplicate + rule-break rejected | **Done** | Invoices 8–12 across SHIP-A/B/C funded; duplicate rejected `#104`, unapproved shipper rejected `#106`. |
| 5 | Waterfall + worse FX | **Done** | Testnet repayments 8/9 at FX 1500 and 10 at FX 1725; holdback fell from ~135,000 to ~5,478 USDT. |
| 6 | Late pauses funding, default hits junior, recovery | **Done** | Two late flags, funding blocked `#107`, default write-down 935,000 USDT, partial recovery posted. |
| 7 | Withdrawals settle/roll over | **Done** | Investor withdrawal queued and settled at epoch 3. |
| 8 | Spreadsheet match | **Done** | `scripts/reconcile_spreadsheet.py` recomputes tranche values and prices in Python from the recorded run's raw components and compares them with indexed epochs. Result: `demo/acceptance-sheet.csv` — all three epochs match. Note: the contract events publish pool value and prices, not cash/tranche splits, so the comparison covers those published fields plus the formula chain. |
| 9 | Public track record + indexer rebuild | **Done** | Public page renders the real pool and 15 invoices from testnet events; indexer rebuild from cursor works. |

Cross-cutting gates: external audit (auditor not yet chosen), mainnet config externalised in `infra/env/`, upgrade/migration tested on testnet (`docs/UPGRADE.md`) but must be repeated with audit-fixed wasm, production multisig keys not generated here.

`scripts/dry-run.sh` prints the checklist and commands for the recorded run.
