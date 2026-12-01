# Production readiness tracker

Status of the MVP against a real production launch. **"Done" means done on testnet/demo** — it does not mean production-operational. Anything marked External needs a decision, a key, or a third party.

Legend: **Done** · **Partial** · **Not started** · **External**

---

## 1. Product and app UX

| # | Item | Status | Notes / next action |
| --- | --- | --- | --- |
| P1 | Shared `PoolSelect` with readable names, full asset address on public page | **Done** | Used by admin, originator and investor. Admin also has the custom-address escape hatch. `/config` marks active pools; the old duplicate-labeled pool is shown as `OLD (do not use)` with a short pool-address suffix. |
| P2 | Originator **uploads a file** and the system computes the SHA-256 automatically | **Done** | File input in the originator app; API hashes uploaded bytes and returns the SHA-256. `Register onchain` is disabled until the hash exists. Actual file persistence is P3. |
| P3 | Private encrypted document store (S3-compatible), accessible only to ops and the pool originator | **Not started** | `/documents` stores metadata and hash only. No real file storage connected. |
| P4 | Admin **Verify invoice** action in the UI | **Done** | Admin console calls `registry.verify(id, fx_rate)` using the registry address from `GET /config`. Must be signed by the ops address from `/config`; verified end-to-end on testnet (invoice 15, tx `d6533c8d…`). Pause/params/upgrade still need the 2-of-3 admin (P7). |
| P5 | Admin batch whitelist / unwhitelist | **Done** | Wallet list entered as comma-separated addresses; could be improved with a wallet directory later. |
| P6 | Admin parameter editing UI (`set_params`) | **Done** | `GET /pool-config` reads the live contract config; the admin console loads typed fields, edits them, and runs `set_params` through the multisig flow. No-op update verified on testnet (tx `516acee3…`). |
| P7 | Two-signature admin console | **Done** | Admin actions are built with the multisig address as source, signed by two different Varial accounts, combined via `/tx/combine` and submitted. Pause/unpause verified on testnet (`5a3424d7…`, `ca3b00b0…`). Upgrade and migrate are available in the same panel. |
| P8 | Investor statements / position history | **Partial** | Epoch history and live position are shown; downloadable statements are not built. |
| P9 | KYC provider integration and webhook mapping | **Partial** | Persona chosen. `POST /kyc/start` creates an inquiry with the wallet as `reference-id`; the signed Persona webhook maps `inquiry.approved/completed/failed/declined` to our KYC statuses. Investor and originator apps have a Verify identity action. Needs Persona sandbox credentials (`PERSONA_API_KEY`, `PERSONA_WEBHOOK_SECRET`, `PERSONA_TEMPLATE_ID`) and the deployed API webhook URL configured in the Persona dashboard. See [PERSONA-SETUP.md](./PERSONA-SETUP.md) for the exact steps. |
| P12 | Show receipt tokens on the investor side | **Done** | Investor app shows a "Your share tokens" section with vault symbol, plain-language tranche, the wallet's balance and a Stellar Expert contract link. `GET /vaults?pool=` reads indexed vault addresses and simulates `symbol`/`name`/`decimals` from the contracts. |
| P13 | Programmatic invoice verification via API | **Done** | Originator dashboard shows a plain "Coming soon" line: automatic verification is coming; ops checks each document by hand today. No badge used. |
| P10 | Varial mobile / WalletConnect support | **Not started** | Desktop extension integration works via `@stellar/varial-sdk`; mobile is an optional enhancement. |
| P11 | Live NGN/USDT rate for verification | **Partial** | `GET /fx-rate` fetches a sourced, timestamped quote (TLT P2P mid → CoinGecko → Coinbase, 60s cache) and the admin UI can fill the rate from it. Ops still reviews and signs the integer. No contracted oracle/SLA or onchain price feed yet; free keyless sources must be replaced for production. |

## 2. Offchain infrastructure

| # | Item | Status | Notes / next action |
| --- | --- | --- | --- |
| I1 | Postgres schema and migrations | **Done** | `infra/db/001_init.sql`; idempotent apply. |
| I2 | Indexer with cursor pagination and idempotent projection | **Done** | Rebuild from `INDEXER_START_LEDGER`; handles SDK v17 event shapes. Tracks a separate `indexer_state.consumed_ledger`, follows the RPC cursor to tip with fallback providers, and maps vault addresses to pools/tranches so vault mint/burn events populate investor positions idempotently. |
| I3 | API: reads, unsigned XDR build, signed XDR submit | **Done** | No signing keys held by backend. |
| I4 | API `/config` for system-fetched addresses | **Done** | Apps no longer ask developers for contract addresses. |
| I5 | Keeper late/default detection and TTL bump XDR | **Done** | Alerts currently go to stdout. |
| I6 | Production Postgres, backups, connection pooling | **Not started** | Local DB used so far. |
| I7 | Monitoring/alerting sink for failed transactions, late invoices, keeper failures | **Not started** | Hooks exist; external sink not configured. |
| I8 | API hardening: auth/rate limits, CORS allowlist, webhook signature verification | **Not started** | Webhook uses a shared secret; CORS is currently `*`. |
| I9 | Indexer lag monitoring and replay check on the acceptance pool | **Partial** | `replay:check -- <pool>` exists; fixture is for the shared model scenario, not the recorded dry run. |
| I10 | Show the originator's invoice number in indexed reads | **Done** | The deployed testnet registry cannot be upgraded (its wasm predates `upgrade`), so the indexer now hydrates missing fields from `get_invoice` on each register event; `backfill:invoices` repaired history. The contract source emits the full event for future deployments. |
| I11 | Per-originator pool assignment | **Not started** | Post-deployment. Today `/config` has one global `originatorPools` list and one originator. Replace with assignments keyed by originator address, resolve after wallet connect, and let ops assign factory-created pools. Contract already enforces one originator per pool — no contract change needed. Add pagination to `/invoices`. See `docs/SCALING-ORIGINATORS.md`. |

## 3. Security, audit and compliance

| # | Item | Status | Notes / next action |
| --- | --- | --- | --- |
| S1 | Contracts implemented with invariant/property/differential tests | **Done** | Audit package in `audit/`. |
| S2 | Upgrade + storage migration tested on testnet | **Done** | `docs/UPGRADE.md`. Must be repeated with audit-fixed wasm. |
| S3 | External audit completed and findings fixed | **External** | Auditor not chosen. Branch from `audit-freeze-2026-11-27`. |
| S4 | Production 2-of-3 multisig keys generated outside developer laptops | **External** | Test identities are in the CLI keyring and must never be reused. |
| S5 | Ops and keeper production keys, separate from admin | **External** | Test identities exist; production keys not generated. |
| S6 | Mainnet config: USDT0 address/decimals, payout/servicer/protocol addresses | **External** | Config is externalised; real values still required. |
| S7 | No PII onchain; documents as hashes; wallets as addresses | **Done by design** | Verify again during audit. |
| S8 | Legal/operational: true sale, notice of assignment, recourse policy | **External** | Business/legal work outside the code. |

## 4. Acceptance evidence

| # | Item | Status | Notes |
| --- | --- | --- | --- |
| A1 | Nine PRD acceptance criteria on testnet | **Done** | `docs/ACCEPTANCE.md`, `demo/dry-run.log`. |
| A2 | Independent spreadsheet reconciliation | **Done** | `demo/acceptance-sheet.csv`. |
| A3 | Recorded dry run repeated after audit fixes | **Not started** | Required before mainnet go-live. |

---

## Definition of "finished product"

This system is production-ready when:

1. **P2, P3, P4, P7, I6, I7, I8** are done — an operator can run the whole lifecycle from the apps, documents are uploaded and stored safely, and monitoring works.
2. **S3, S4, S5, S6** are closed — audit findings fixed, real keys and mainnet config in place.
3. **A3** passes — the full dry run is repeated with the final wasm and recorded again.

Until then it is a working, tested MVP on testnet — not a production service.

## Related docs

- [What are we building?](./WHAT-ARE-WE-BUILDING.md)
- [Entity flows](./ENTITY-FLOWS.md)
- [How to test it](./HOW-TO-TEST.md)
- [Acceptance status](./ACCEPTANCE.md)
- [Audit package](../audit/README.md)
- [Upgrades](./UPGRADE.md)
