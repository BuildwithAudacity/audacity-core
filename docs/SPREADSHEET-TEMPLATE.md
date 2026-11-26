# Independent spreadsheet template (criterion 8)

Prepare this sheet **separately from the reference model** during the recorded dry run. It is the independent check that tranche values and share prices match an outside calculation, not a restatement of `demo/epochs.csv`.

Columns, one row per epoch close:

| Column | Meaning | Formula / source |
| --- | --- | --- |
| A | Epoch | onchain event |
| B | Cash (USDT, 7dp) | pool snapshot |
| C | Advances outstanding | sum of non-defaulted funded invoices' unrepaid principal |
| D | Accrued income | sum of performing invoices' `A × discount rate × days / 365` minus income already repaid |
| E | Pool value | `B + C + D` |
| F | Senior value | prior senior value + `prior senior × target rate × cycleDays / 365`, capped at E |
| G | Junior value | `E − F` |
| H | Senior supply | vault total supply |
| I | Junior supply | vault total supply |
| J | Senior price | `F × 10^7 / H` |
| K | Junior price | `G × 10^7 / I` |
| L | Check sum | `F + G − E` (must be 0) |
| M | Model pool value | reference model fixture |
| N | Difference | `E − M` (must be 0) |

Also add one row per invoice with face value, FX rate, advance, days outstanding, discount, waterfall split and holdback. The repayment split must follow: principal → income → servicing fee → protocol fee → holdback.

The model side is available in `demo/epochs.csv` and `demo/differential/expected.json`; the onchain side comes from `GET /epochs` after the indexer has ingested the dry run. `pnpm --filter @audacity/indexer replay:check -- <pool>` compares them automatically once a pool address is known.
