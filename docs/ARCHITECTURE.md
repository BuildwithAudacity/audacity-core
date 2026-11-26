# Architecture — Audacity Receivables MVP

Status: proposed. No code has been written yet. This document is the blueprint for the monorepo scaffold and the first implementation slice.

Source of truth: [PRD](./PRD.md) and [Glossary](./GLOSSARY.md).

## 1. Goals and constraints

- One asset class (freight invoices), one pool asset at launch (USDT), one pool at a time — but the design must support multiple pools and multiple supported assets without code changes.
- Testnet first; mainnet is the **same code plus a config change and an audit** — no rewrite.
- The chain is authoritative. Every offchain table is a cache rebuildable from events.
- The backend never holds a user signing key. It builds unsigned transactions; wallets sign; signed XDR is submitted.
- All per-pool economics (advance rate, senior share, cycle length, tenor limits, fees, thresholds, caps) are parameters set at pool creation, never constants in code.

## 2. System shape

```mermaid
flowchart LR
    subgraph Clients["Next.js apps (apps/*)"]
        Admin[admin]
        Orig[originator]
        Inv[investor]
        Public[public]
    end
    subgraph Offchain["Offchain (services/*)"]
        API[api<br/>REST + unsigned tx builder]
        Indexer[indexer<br/>RPC events -> Postgres]
        Keeper[keeper<br/>cron: late, default, TTL]
        Store[(S3-compatible<br/>doc store)]
        KYC[KYC provider<br/>webhook]
    end
    subgraph Chain["Stellar / Soroban (contracts/*)"]
        Factory[pool_factory]
        Pool[pool]
        Vault[tranche_vault x2]
        Registry[invoice_registry]
    end
    subgraph Infra["Infrastructure"]
        DB[(Postgres)]
        RPC[Stellar RPC / testnet]
    end

    Clients -->|"REST"| API
    API -->|"unsigned XDR"| Clients
    Clients -->|"signed XDR"| RPC
    KYC -->|"result webhook"| API
    API --> Store
    API --> DB
    RPC -->|"ledger events"| Indexer
    Indexer --> DB
    Clients --> DB
    Keeper --> DB
    Keeper --> RPC
    API --> RPC
    Factory --> Pool
    Pool --> Vault
    Pool --> Registry
    Pool --> RPC
```

### Component responsibilities

| Component | Owns | Must not do |
| --- | --- | --- |
| `api` | KYC records, document uploads/hashes, unsigned transaction construction, signed-XDR submission, read models for apps | Hold signing keys, decide pool economics, be the source of truth for positions |
| `indexer` | Projection of all contract events into Postgres; replay/rebuild command | Write to chain, own business rules beyond decoding |
| `keeper` | Mark late/default by due date, extend TTLs on open invoices, alert ops | Hold admin keys, move funds |
| `db` | Rebuildable cache: pools, invoices, positions, requests, events, stats, KYC status | Be authoritative for balances |
| `doc store` | Private, encrypted invoice/waybill/shipper-confirmation files; SHA-256 digest | Expose documents publicly |
| `apps/*` | Wallet connection, form UX, signing, display of indexed state | Hold any privileged key, compute tranche math independently of chain |

## 3. Contract design

Rust workspace on `soroban-sdk = 29.0.1` (the mainnet-recommended SDK for Protocol 30). Share math, SEP-41 token behaviour, allowlist, pausing and roles are implemented directly in `shared`, `tranche_vault` and `pool` rather than taking an OpenZeppelin dependency — see D6 in [DECISIONS.md](./DECISIONS.md) and the reasoning in [PHASE0.md](./PHASE0.md).

The pool contract uses pool-side cash bookkeeping; the SEP-41 token transfer integration is wired at deployment time. That integration point is tracked for the acceptance phase, not hidden in the accounting tests.

### 3.1 `pool_factory` (one instance)

- State: supported-asset list, admin (multisig), stored wasm hashes for `pool` and `tranche_vault`, pool list.
- Functions: `add_asset`, `remove_asset`, `create_pool(config)`, `upgrade_*`, `get_pools`.
- `create_pool` deploys one `pool` and two `tranche_vault` contracts from stored hashes, wires admin/ops/keeper roles and the config, registers the pool, emits `pool_created`.
- Auth: admin multisig only. Removal of an asset blocks new pools only, never existing ones.

### 3.2 `tranche_vault` (two per pool)

- SEP-41 fungible token, allowlist-gated transfers; only its owning `pool` may mint/burn.
- State: name/symbol/decimals, total supply, price-per-share view (derived), allowlist, owner pool, paused flag.
- Transfers to a non-allowlisted address revert. Allowlist is written by the pool from ops decisions.

### 3.3 `invoice_registry` (one instance)

- Global invoice records and duplicate detection across all pools.
- Duplicate key: hash(`shipper_id`, `invoice_number`, `seller_ref`) — rejected in any pool.
- Functions: `register(invoice)`, `verify(id, fx_rate)`, `get_stats(originator)`, status transitions used by `pool` (`mark_funded`, `mark_repaid`, `mark_late`, `mark_default`, `post_recovery`).
- Ops verifies documents and rate; originator registers. Status is shared with the indexer via events.

### 3.4 `pool` (one per pool)

The centre. Holds the pool asset, runs epochs, funds invoices, runs the waterfall, values both tranches.

- Config (set at creation, changeable by admin within bounds via `set_params`): asset, tranche split, advance rate, discount rate, servicing fee, protocol fee, cycle length, tenor min/max, concentration caps, approved shippers, late/default thresholds, minimum junior ratio, deposit caps.
- Roles: admin (multisig), ops, keeper. No role can transfer pool assets to an arbitrary address; payout address is config, set per pool.
- Functions per PRD §Smart contracts: `whitelist/unwhitelist`, `request_deposit`, `request_withdraw`, `cancel_request`, `close_epoch`, `fund_invoice`, `post_repayment`, `mark_late`, `mark_default`, `post_recovery`, `set_params`, `pause`.
- Every state change emits a typed event matching the PRD event list.

### 3.5 Trust boundaries

- `require_auth` on every externally callable function; never trust an address argument without it.
- Cross-contract calls: `pool` reads invoice state from `invoice_registry` and calls `tranche_vault` mint/burn. The registry is not allowed to move pool cash; the vault is not allowed to initiate issuance.
- Admin multisig: 2-of-3 on testnet, threshold revisited before mainnet. Ops and keeper keys hold ops/keeper roles only.
- Pause blocks deposits and funding, never repayments or withdrawal of free cash.

## 4. Accounting model (the hard part)

All amounts `i128` in the asset's smallest units (7 decimals for classic Stellar assets). Round in the pool's favour.

```text
A = F × advance_rate
D = A × discount_rate × days_outstanding / 365

repayment waterfall:
  1 principal (up to A)
  2 discount income (up to D)
  3 servicing fee (originator)
  4 protocol fee (AudaCity)
  5 holdback (seller)

pool_value = cash + advances_outstanding(non-defaulted) + accrued_income(performing)
senior_value = min(pool_value, senior_value + senior yield accrual)
junior_value = pool_value - senior_value   // junior takes all upside and first loss
share_price  = tranche_value / tranche_supply
```

If a loss exceeds junior value, junior goes to zero and senior is reduced to pool value. A short repayment consumes holdback before fees, then income, then principal. A recovery after default re-enters the waterfall while the invoice stays `Defaulted`.

Invariants to enforce in code and property tests:

1. `tranche_values_sum == pool_value`
2. `pool_value == cash + outstanding advances + accrued income - write-downs`
3. `share_price >= 0` for both tranches
4. No invoice funded if junior would fall below `min_junior_ratio` (default 15%)
5. No funding while paused or while late invoices exceed the pool's late threshold
6. Concentration caps checked against outstanding advances at funding time

`close_epoch()` order (must not change): accrue income → apply write-downs → accrue senior yield and recompute tranche values → price shares → settle deposits → settle withdrawals oldest-first from free cash with rollover.

## 5. Offchain data model (outline)

- `pools` — onchain address, config snapshot, asset, status, created_at
- `pool_params_history` — admin parameter changes with ledger sequence
- `investors` / `kyc_records` — wallet, status, provider reference, date (no KYC documents)
- `whitelist_entries` — pool, wallet, status
- `invoices` — registry record + status + FX rate + advance/repaid amounts + hash
- `documents` — invoice id, object key, sha256, mime, uploader
- `requests` — id, pool, tranche, wallet, type, amount/shares, status, epoch
- `positions` — pool, tranche, wallet, shares
- `epochs` — pool, sequence, closed_at, prices
- `events` — ledger sequence, contract id, event name, typed payload, tx hash (replay source)
- `originator_stats` — derived counts/amounts for public track record

A full `rebuild` command truncates projections and replays `events` from ledger 0; it is run in CI against the recorded dry run.

## 6. API surface (outline)

- `POST /kyc/webhook` — provider result → status against wallet
- `GET /kyc/:wallet`, `GET /whitelist/:pool/:wallet`
- `POST /documents` — upload bundle, return SHA-256
- `GET /pools`, `GET /pools/:id`, `GET /invoices`, `GET /stats/:originator`
- `POST /tx/build/...` — unsigned XDR for each onchain action
- `POST /tx/submit` — accepts signed XDR only
- `GET /events` — for indexer/debug
- Admin endpoints: whitelist batch, verify invoice, post rate, post repayment, mark late/default, close epoch, set params, pause

## 7. Frontends

Four Next.js apps sharing `packages/ui`, `packages/sdk` and `packages/shared`:

- `apps/admin` — ops queue, batch whitelist, verify/repost repayments, epochs, alerts, config/roles
- `apps/originator` — KYC, invoice upload + register, fund, pool/repayment status
- `apps/investor` — KYC, whitelist status, deposit/withdraw requests, position/share price/statements
- `apps/public` — unauthenticated track record and pool stats

All use `@stellar/varial-sdk` (Varial, formerly Freighter) for signing. No app holds privileged keys.

## 8. Environments and config

| Environment | Chain | Purpose |
| --- | --- | --- |
| `local` | Stellar Quickstart Docker | Fast contract iteration |
| `testnet` | Stellar testnet, mock USDT | Acceptance dry run; must be recorded |
| `mainnet` | Stellar mainnet, USDT0 | Config change + audit only, no code fork |

Config lives in `infra/env/` and `packages/shared/src/config/`: asset addresses/decimals, wasm hashes, role addresses, pool defaults, RPC URLs, doc-store credentials. Secrets via env vars; no secrets in repo. Mainnet readiness items are tracked in [DECISIONS.md](./DECISIONS.md).

## 9. Test strategy

- Rust unit tests for every contract function and failure path.
- Property tests for invariants 1–6 using randomized sequences of deposits, fundings, repayments, defaults and recoveries.
- Scenario tests: full cycle, late invoice, default larger than junior, partial recovery, paused pool, non-allowlisted transfer rejected, duplicate invoice rejected, originator touching another pool rejected.
- Offchain: indexer replay test against fixture events; API contract tests; app E2E with a mocked wallet.
- Acceptance: one recorded testnet dry run matching PRD acceptance criteria, with an independent spreadsheet of tranche values.

## 10. Prerequisites / toolchain

Available locally: `cargo` 1.93, `rustc` 1.93, `node` 24, `pnpm` 10, `npm` 11, `git`.

Missing and needed before implementation: `stellar` CLI (contract build/deploy), Docker (Stellar Quickstart + Postgres), a Postgres client/server. Install in phase 0; pin versions in `rust-toolchain.toml` and `package.json` engines.
