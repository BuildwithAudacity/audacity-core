# Accounting and security invariants

| # | Invariant | Where enforced | Where tested |
| --- | --- | --- | --- |
| I1 | `senior_value + junior_value == pool_value` | `derive()` in `pool`; junior is defined as the remainder | `assert_invariants` in all pool tests and the randomized run |
| I2 | `pool_value == cash + unrepaid advances on performing invoices + accrued income` | `derive()`; defaults remove principal/income from performing state | `assert_invariants`, differential snapshot comparison |
| I3 | No negative cash, supplies, tranche values or share prices | Guards on every mutation; `bps_down`/`ceil_div` reject invalid inputs | `assert_invariants`, `shared::test::rejects_bad_inputs` |
| I4 | `senior_value <= pool_value` (senior cannot exceed NAV) | `cap_senior` after yield and default | `late_default_and_recovery`, randomized run |
| I5 | Junior absorbs first loss | Default reduces pool value; senior capped; junior is the remainder | `late_default_and_recovery`, differential fixture |
| I6 | Funding blocked if junior below `min_junior_ratio_bps` | `fund_invoice` | `pause_blocks_funding_but_not_repayment` indirectly; funding guard is in the differential scenario |
| I7 | Per-shipper concentration cap checked against outstanding advances | `fund_invoice` | differential scenario; unit test coverage partial |
| I8 | Late threshold blocks new funding | `fund_invoice` | `full_cycle_keeps_invariants` late block path |
| I9 | Pause blocks deposits/funding, never repayments or withdrawals | `request_deposit`, `fund_invoice`; repayment/withdraw paths have no pause check | `pause_blocks_funding_but_not_repayment` |
| I10 | A duplicate invoice key fails in any pool | `invoice_registry::register` hashes shipper|number|seller globally | `duplicate_rejected_across_any_pool` |
| I11 | An originator can only touch its own pool | `config.originator` in pool; `invoice.pool == caller` in registry | `factory_deploys_two_pools_from_stored_wasm`, registry auth guards |
| I12 | Only allowlisted addresses may hold shares | Vault `mint`/`transfer`/`transfer_from` check destination allowlist | `non_allowlisted_recipient_is_rejected` |
| I13 | Privileged functions require auth | `require_auth` on admin/ops/keeper/pool/wallet entry points | Auth tests for factory, registry, vault; all generated clients exercise auth in tests |
| I14 | Rounding favours the pool | `bps_down` for payouts; `ceil_div`/`bps_up` for amounts the pool receives | `rounding_matches_reference_model` |
| I15 | Token movements mirror accounting changes | Pool transfers on deposit, refund, funding, repayment, fee/holdback payout and withdrawal | Token-balance assertions in `full_cycle_keeps_invariants` |
| I16 | Contract output equals reference model on the recorded scenario | Differential test compares all epoch snapshots and invoice economics | `differential_test::contract_matches_reference_model` |

## Deliberately not yet proven

- Contract upgrade path and storage migration with the final audit-fixed wasm (`P4.5`); the mechanism is tested on testnet.
- Production multisig threshold behaviour with real keys.
- External audit of these invariants by a third party.
- Full testnet acceptance run (nine criteria in `docs/ACCEPTANCE.md`).
