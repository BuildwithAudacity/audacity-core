# Phase 4 — acceptance status

The MVP is accepted when all nine PRD criteria pass in one recorded testnet dry run.

| # | Criterion | Status | Evidence / gap |
| --- | --- | --- | --- |
| 1 | Two assets, two pools | **Deployed** | Two SAC assets and two pools exist on testnet (`docs/TESTNET-DEPLOYMENT.md`); still needs a recorded dry run with tx hashes. |
| 2 | KYC + batch whitelist + blocked wallet | Partial | KYC webhook, wallet gating and batch whitelist UI implemented; testnet run pending. |
| 3 | Deposits settle at epoch close | **Automated** | Differential test compares epoch snapshots with the reference model. |
| 4 | 5 invoices / 3 shippers, duplicate + rule-break rejected | Partial | Invoice tests cover duplicate and eligibility; the five-invoice run is in the shared differential scenario with two shippers. |
| 5 | Waterfall + worse FX | **Automated** | Differential scenario includes a 1725 FX repayment; all invoice economics match exactly. |
| 6 | Late pauses funding, default hits junior, recovery | **Automated** | Contract tests and differential scenario cover all three. |
| 7 | Withdrawals settle/roll over | **Automated** | Contract test plus differential final epoch. |
| 8 | Spreadsheet match | Partial | [Template](./SPREADSHEET-TEMPLATE.md) and model values exist; the independent sheet must still be filled from the dry run. |
| 9 | Public track record + indexer rebuild | Partial | Public page renders indexed data; `replay:check -- <pool>` compares indexed epochs to the model once a dry-run pool exists. |

Cross-cutting gates: external audit (auditor not yet chosen), mainnet config externalised in `infra/env/`, upgrade/migration test not yet performed, production multisig keys not generated here.

`scripts/dry-run.sh` prints the checklist and commands for the recorded run.
