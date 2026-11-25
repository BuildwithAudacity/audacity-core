# Audacity Receivables MVP: PRD

> Source: [Claude artifact](https://claude.ai/artifact/LmUEMdRsvi6e1mnXeVow8F), tab "Tab 1". Dated Nov 24, 2026. Converted from the live document; the two diagrams are reproduced below in Mermaid.

Nov 24, 2026 · @Someone

## Overview

The MVP is a Stellar-based pool that lets investors fund freight invoices in USDT for 30 to 90 days, with every invoice, repayment and loss recorded onchain. It ships on Stellar testnet first and must be ready for mainnet.

**MVP is done when** a full cycle runs on testnet with simulated Trucki invoices: deposits in, invoices funded, repayments posted, one late invoice and one default handled, yields paid, withdrawals honoured, and the track record page shows the result.

Audacity runs its own first pool (Freight Pool I) on this infra, with Trucki as the pilot invoice seller. The same contracts later serve outside originators like Vendorcredit and Finceptive.

New to a term? See [GLOSSARY.md](./GLOSSARY.md).

## Scope

The MVP covers one asset class (freight invoices), one pool asset at launch (USDT), and one pool at a time. Users complete KYC in the app; ops whitelists passed wallets and handles bank-side collections by hand.

### Assumptions and placeholders

Per-pool values are parameters set at pool creation, never constants in code.

| Item | MVP value | Status |
| --- | --- | --- |
| Chain | Stellar (Soroban smart contracts) | Decided |
| Pool asset | USDT (USDT0) on Stellar; mock USDT on testnet | Decided |
| Supported assets | Admin-managed list; one asset per pool | Decided |
| Invoice currency | Naira face value, converted to USDT at funding | Decided |
| KYC | In-app, through a provider; whitelisting by ops | Decided |
| Invoice tenor | 30 to 60 days, max 90 | Placeholder |
| Advance rate | 80 to 90% | Per-pool parameter |
| Senior share | 80 to 85% of pool | Per-pool parameter |
| Cycle length | 30 days | Per-pool parameter |
| Late / default | 30 / 90 days past due | Per-pool parameter |

## Users and roles

Five roles touch the contracts. Shippers never use the app; they only pay a bank account.

| Role | Who | Can do onchain | App |
| --- | --- | --- | --- |
| Admin | AudaCity, via multisig | Create pools, manage supported assets, set parameters, grant and revoke roles, pause, upgrade contracts | Admin console |
| Ops / servicer | AudaCity ops team | Whitelist wallets that passed KYC, verify invoices, post repayments, mark late and default, close epochs | Admin console |
| Originator | AudaCity SPV (pilot); Vendorcredit-type lenders later | Submit invoices to its own pool, hold the junior tranche, draw down funded advances | Originator app |
| Investor | Wallets that passed KYC in the app and were whitelisted | Request deposits and withdrawals in the senior tranche, view positions | Investor app |
| Viewer | Anyone | Read track record and pool stats | Public page |

Rules the contracts enforce:

- Only allowlisted addresses can hold pool tokens. Transfers to non-allowlisted addresses fail.
- An originator can only touch its own pool.
- Ops cannot change pool parameters or move funds to arbitrary addresses.
- Admin actions require the multisig. No single key can drain a pool.
- Seller payout addresses are set per pool by admin, not per invoice by the originator.

## Core flows

Eight flows make up the MVP. Each is an acceptance test on testnet.

1. **Pool setup.** Admin picks the pool asset from the supported list (USDT at launch) and creates a pool with its tranche split, advance rate, cycle length, tenor limits, concentration caps, approved shipper list, fees and late/default thresholds. The originator deposits its junior capital.
2. **KYC and whitelisting.** An investor connects a wallet and completes KYC in the app through the KYC provider. The backend stores the result against the wallet. Ops reviews the passed list in the admin console and whitelists those wallets onchain in a batch. Until then, the app shows the wallet as pending.
3. **Deposit.** A whitelisted investor requests a senior deposit in USDT. At epoch close, the request settles and the investor receives senior vault shares at the current share price.
4. **Invoice submission.** The originator uploads an invoice: shipper, naira amount, issue and due dates, invoice number, and supporting files (invoice, waybill, shipper confirmation). The backend stores files offchain and the originator registers the invoice onchain with a hash of those files.
5. **Verification and funding.** Ops checks the documents and confirms with the shipper, then marks the invoice verified and posts the NGN/USDT rate. The originator calls fund. The contract checks eligibility, then sends the USDT advance to the pool's payout address. Ops converts it and pays the seller in naira.
6. **Repayment.** The shipper pays the pool's bank collection account in naira. Ops converts it to USDT and posts it onchain against the invoice. The contract runs the waterfall: pool principal, pool income, fees, then the holdback back to the seller.
7. **Late and default.** A keeper job or ops marks invoices late at 30 days past due and default at 90. Defaulted amounts are written down against junior first, then senior. New funding pauses if late invoices pass a pool threshold. A recovery posted after default flows through the waterfall.
8. **Withdrawal.** An investor requests a withdrawal. At epoch close, requests settle from free cash, oldest first. Unfilled requests carry to the next epoch.

## Architecture

The pool contract is the centre: it holds the pool asset, funds invoices and runs the waterfall. Everything offchain can be rebuilt from its events.

Original diagram caption: *"Apps talk to the API, users sign onchain, and ops bridges the bank side."*

```mermaid
flowchart TB
    subgraph WebApps["Web apps"]
        Inv["Investor app<br/>deposit, withdraw"]
        Orig["Originator app<br/>submit, fund invoices"]
        Admin["Admin console<br/>ops queue, epochs"]
        Pub["Public page<br/>track record"]
    end
    subgraph Backend["AudaCity backend"]
        API["API + document store<br/>builds tx, stores files"]
        Index["Indexer + Postgres<br/>rebuilds state from events"]
        Keeper["Keeper<br/>late, default, TTL extension"]
    end
    subgraph Chain["Stellar / Soroban contracts"]
        Factory["pool_factory<br/>deploys pools"]
        Pool["pool<br/>epochs, waterfall"]
        Vault["share_token x2<br/>senior, junior"]
        Registry["invoice_registry<br/>invoices, stats"]
    end
    subgraph Ops["Offchain, handled by ops"]
        Seller["Seller (Trucki)<br/>gets naira advance"]
        Shipper["Shipper<br/>pays at due date"]
        Bank["Bank collection account<br/>ops posts payments onchain"]
    end
    WebApps -->|"API calls"| API
    API -->|"unsigned tx"| Chain
    Chain -->|"events"| Index
    Index -->|"status, TTL calls"| Keeper
    Pool -->|"advance, holdback"| Seller
    Shipper -->|"repayments"| Bank
```

**Users sign transactions in their own wallets; the API never holds a signing key.**

## Smart contracts

Four Soroban contracts, written in Rust on [OpenZeppelin Stellar Contracts](https://docs.openzeppelin.com/stellar-contracts) for tokens, access control, pausing and upgrades. Vault shares are SEP-41 fungible tokens with an allowlist.

**Each pool is a vault.** Investors deposit the pool asset and receive shares; the share price rises with pool income and falls with write-downs, exactly like an ERC-4626 vault. A pool has two vaults, one per tranche, over the same cash and invoices. The one difference from a standard ERC-4626 vault is timing: invoices can't be sold early, so deposits and withdrawals are requests settled at epoch close (the async pattern of ERC-7540). Use the OpenZeppelin Soroban vault module for share math where it fits, and replace instant deposit and withdraw with the request queue.

### Contracts

| Contract | Instances | Purpose |
| --- | --- | --- |
| `pool_factory` | 1 | Keeps the supported-asset list; deploys pools and their two tranche vaults from stored wasm hashes; keeps the pool list |
| `pool` | 1 per pool | Holds the pool asset, runs epochs, funds invoices, runs the waterfall, values both tranches |
| `tranche_vault` | 2 per pool | Senior and junior vault shares; only the pool mints and burns; transfers limited to whitelisted wallets |
| `invoice_registry` | 1 | Every invoice across all pools, duplicate checks, status, originator track record stats |

### Key functions

| Contract | Function | Caller | What it does |
| --- | --- | --- | --- |
| `pool_factory` | `add_asset(asset)` / `remove_asset(asset)` | Admin | Adds or removes a currency from the supported list; removal blocks new pools only |
| `pool_factory` | `create_pool(config)` | Admin | Checks the asset is supported, deploys pool + senior and junior vaults, registers pool |
| `pool` | `whitelist(wallets)` / `unwhitelist(wallets)` | Ops | Allows KYC-passed wallets to hold this pool's vault shares, in batches |
| `pool` | `request_deposit(tranche, amount)` | Whitelisted investor or originator | Transfers asset into escrow, queues request |
| `pool` | `request_withdraw(tranche, shares)` | Share holder | Locks shares, queues request |
| `pool` | `cancel_request(id)` | Requester | Cancels before epoch close |
| `pool` | `close_epoch()` | Ops | Accrues income, prices shares, settles deposits then withdrawals |
| `pool` | `fund_invoice(invoice_id)` | Originator | Checks eligibility, sends advance to payout address |
| `pool` | `post_repayment(invoice_id, amount, ref)` | Ops | Takes asset in, runs waterfall, updates invoice |
| `pool` | `mark_late(invoice_id)` / `mark_default(invoice_id)` | Ops or keeper | Status change after due-date thresholds; default writes down |
| `pool` | `post_recovery(invoice_id, amount, ref)` | Ops | Recovery after default, back through waterfall |
| `pool` | `set_params(params)` / `pause()` | Admin | Change parameters within bounds, halt funding |
| `invoice_registry` | `register(invoice)` | Originator | Stores invoice and doc hash, rejects duplicates |
| `invoice_registry` | `verify(invoice_id, fx_rate)` | Ops | Marks documents and shipper confirmation checked; records the funding rate |
| `invoice_registry` | `get_stats(originator)` | Anyone | Funded, repaid, late and defaulted counts and amounts |

### Invoice record

| Field | Type | Notes |
| --- | --- | --- |
| `id` | u64 | Assigned by registry |
| `pool` | Address | Pool it belongs to |
| `originator` | Address | Submitting originator |
| `seller_ref` | String | Seller name or id (Trucki) |
| `shipper_id` | Symbol | From the pool's approved shipper list |
| `invoice_number` | String | Seller's own number |
| `currency` | Symbol | Invoice currency, `NGN` for the pilot |
| `face_value_local` | i128 | Face value in the invoice currency |
| `fx_rate` | i128 | Local units per 1 pool asset, fixed at verification |
| `face_value` | i128 | Face value in the pool asset, from the rate |
| `issue_date`, `due_date` | u64 | Unix seconds |
| `doc_hash` | BytesN<32> | SHA-256 of the document bundle |
| `advance`, `repaid` | i128 | In the pool asset; set on funding and repayment |
| `status` | enum | See lifecycle |

Duplicate key = hash of `shipper_id`, `invoice_number` and `seller_ref`. A second register with the same key fails, in any pool.

### Events

Every state change emits an event the indexer can rebuild state from: `pool_created`, `deposit_requested`, `withdraw_requested`, `epoch_closed`, `invoice_registered`, `invoice_verified`, `invoice_funded`, `repayment_posted`, `invoice_late`, `invoice_defaulted`, `writedown`, `recovery_posted`, `params_changed`, `paused`, `role_changed`.

### Soroban-specific notes

- All amounts are i128 in the asset's decimals (7 for classic Stellar assets). Round in the pool's favour.
- Invoices and positions live in persistent storage. Every write extends its TTL, and a keeper extends TTLs for open invoices so nothing archives mid-life.
- Contracts are upgradeable through the admin multisig, with a storage version number checked on migration.
- Check all external calls with `require_auth`; no function trusts an address argument without it.

## Invoice lifecycle and pool accounting

Income and losses reach investors through tranche values recalculated at each epoch close. Repayments only move cash; they don't pay investors directly.

### Invoice lifecycle

Original diagram caption: *"Every funded invoice ends repaid or defaulted."*

```mermaid
stateDiagram-v2
    [*] --> Registered
    Registered --> Verified: ops checked docs
    Registered --> Rejected: fails checks, closed
    Verified --> Rejected: fails checks, closed
    Verified --> Funded: advance paid out
    Funded --> Repaid: waterfall run, closed
    Funded --> Late: 30+ days past due
    Late --> Repaid: paid
    Late --> Defaulted: 90 days, written down
    Defaulted --> Defaulted: recovery through waterfall
```

A recovery after default runs through the waterfall; the invoice stays Defaulted with the amount recovered recorded.

A late invoice that gets paid moves straight to Repaid. Rejected and Repaid are final; Defaulted stays open only for recoveries.

### Invoice economics

Each invoice has a face value F, an advance A paid out on funding, and a discount fee D the pool earns for the days the money is out:

```text
A = F × advance rate
D = A × discount rate × days outstanding / 365
```

When the shipper pays an amount R, it is split in this order:

1. Pool principal, up to A
2. Pool discount income, up to D
3. Servicing fee to the originator
4. Protocol fee to AudaCity
5. Whatever is left goes back to the seller (the holdback)

Fees come after the pool is whole, so a short payment hurts AudaCity and the originator before investors.

### Currency and FX

Pools hold USDT, but pilot invoices are in naira. Ops fixes the NGN/USDT rate when verifying an invoice, and every pool-side amount for that invoice is in USDT from then on.

- At funding, the USDT advance goes to the payout address and ops converts it to naira for the seller.
- At repayment, ops converts the naira received to USDT and posts the USDT amount.
- If the naira weakened in between, less USDT comes back. The waterfall order means the shortfall eats the seller's holdback first, then fees, then pool income, then principal.

Whether the seller should carry FX risk this way is a business decision still open.

### Tranche values

- **Pool value** = cash + advances outstanding on non-defaulted invoices + accrued discount income on performing invoices.
- **Senior value** grows at its fixed target rate each epoch, and can never exceed pool value.
- **Junior value** = pool value minus senior value. It takes all upside above the senior target and all losses first.
- If a loss is bigger than junior value, junior goes to zero and senior value drops to pool value.
- **Share price** for each tranche = tranche value divided by its token supply.

### Epoch close

`close_epoch()` runs these steps in order:

1. Accrue discount income on performing invoices.
2. Apply write-downs from defaults in this epoch.
3. Accrue senior yield and recompute both tranche values.
4. Price both share tokens.
5. Settle deposit requests at the new price.
6. Settle withdrawal requests from free cash, oldest first. Partial fills are allowed; the rest rolls over.

### Safety limits

- No invoice is funded if junior value would fall below the pool's minimum junior ratio (default 15%).
- Junior cannot withdraw if that would breach the minimum ratio.
- No invoice is funded while the pool is paused or late invoices exceed the pool's late threshold.
- Concentration caps per shipper are checked against outstanding advances at funding time.

## Offchain components

The offchain side stays lean: one backend, one indexer, one keeper job and three small web apps. The chain is the source of truth; the database is a cache that can be rebuilt from events.

| Component | Job | Suggested stack |
| --- | --- | --- |
| Indexer | Reads contract events from Stellar RPC, writes pools, invoices, positions and stats to the database | TypeScript, Stellar SDK, Postgres |
| API | Serves the apps; handles document upload; receives KYC results; builds unsigned transactions for wallets to sign | TypeScript (Node), REST |
| KYC provider | Runs identity checks inside the investor and originator apps; sends the result to the API by webhook | Smile ID, Sumsub or similar SDK |
| Document store | Holds invoice, waybill and shipper confirmation files; returns the SHA-256 hash for onchain registration | S3-compatible storage, private bucket |
| Keeper | Daily job: marks late and default by due date, extends storage TTLs on open invoices, alerts ops | Scheduled worker |
| Admin console | Ops queue: whitelist KYC-passed wallets, verify invoices, post rates and repayments, close epochs, see alerts | Next.js |
| Originator app | Complete KYC, upload and register invoices, fund verified ones, see pool and repayment status | Next.js |
| Investor app | Complete KYC, see whitelist status, request deposit and withdrawal, see position, share price, statements | Next.js |
| Public page | Pool and originator track record from indexed data | Same app, no login |

### Wallets and keys

- Investors and originators sign with a Stellar wallet (Freighter or similar through a wallet kit).
- Admin is a Stellar multisig account (2 of 3 for testnet, threshold set before mainnet).
- Ops and keeper keys hold only ops and keeper roles, never admin.
- The backend never holds a user's signing key.

## Non-functional requirements

Mainnet-ready means the same code goes live after an audit and a config change, with no rewrite.

### Security

- Unit tests for every contract function, including every failure path.
- Property tests on the accounting: pool value always equals cash plus outstanding advances plus accrued income minus write-downs; tranche values always sum to pool value; no share price goes negative.
- Scenario tests for a full cycle, a late invoice, a default bigger than junior, and a recovery.
- Deposit caps per pool and per wallet, set by admin.
- Pause stops funding and deposits but never blocks repayments or withdrawals of free cash.
- No admin function can transfer pool assets to an arbitrary address.

### Data and privacy

- No personal data onchain. Shipper and seller appear as ids; documents appear as hashes; wallets appear only as addresses.
- KYC documents stay with the KYC provider. The backend stores only the wallet address, KYC status, provider reference and date.
- Invoice documents are private, encrypted at rest, and visible only to ops and the pool's originator.

### Mainnet readiness checklist

- Pool asset address, decimals and payout addresses come from config
- Contract upgrade path tested on testnet, including a storage migration
- Admin multisig and role keys generated and stored outside the dev team's laptops
- TTL extension job running and tested against archived entries
- External audit of all four contracts with findings fixed
- Monitoring and alerts on failed transactions, late invoices and keeper failures

## Acceptance criteria

The MVP is accepted when all of these pass on testnet in one recorded dry run:

- Admin adds mock USDT and a second test asset, and creates a pool in each
- Originator and two investors complete KYC in the app, ops whitelists them in one batch, and a non-whitelisted wallet is blocked
- Deposits settle at epoch close into senior and junior vault shares
- At least 5 invoices across 3 shippers are registered, verified with a rate, and funded; a duplicate and a rule-breaking invoice are rejected
- Repayments run the waterfall, and a worse FX rate reduces the holdback before touching the pool
- One late invoice pauses new funding; one default is written down against junior first; a partial recovery flows back
- Withdrawals settle from free cash and roll over when cash is short
- Tranche values and share prices match an independent spreadsheet of the same run
- The public page shows the originator's track record, and the indexer can rebuild the database from events
