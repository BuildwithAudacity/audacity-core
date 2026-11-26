# Phase 2 — offchain core (status)

Chain is authoritative; Postgres is a rebuildable projection plus API-owned metadata (KYC status, document registry).

## Running locally

```sh
brew services start postgresql@16
pnpm --filter @audacity/indexer db:migrate
pnpm --filter @audacity/indexer dev          # indexer poll loop
pnpm --filter @audacity/api dev              # REST API on :3001
pnpm --filter @audacity/keeper dev           # cron-style worker
```

Local DB: `postgres://audacity:audacity@localhost:5432/audacity` (role/database created during Phase 2).

## Components

| Component | What exists | Notes |
| --- | --- | --- |
| `infra/db/001_init.sql` | pools, invoices, whitelist, requests, positions, epochs, events, KYC records, documents | `events` has a unique key for idempotent ingestion |
| `services/indexer` | RPC `getEvents` → XDR decode → projection; `once`, `rebuild`, poll loop | `rebuild` truncates projections then replays from ledger 1 |
| `services/api` | health, pools, invoices, stats, KYC read/write, documents, unsigned XDR build, signed XDR submit | No signing keys; webhook secret via `KYC_WEBHOOK_SECRET` |
| `services/keeper` | late/default detection, alert sink, unsigned-XDR request to API | TTL top-up is currently an alert only |

## KYC adapter (D2)

The webhook accepts a provider-neutral shape: `{ wallet, status, providerRef?, eventId? }`. Statuses are normalised to `pending | passed | failed`. A concrete provider (Smile ID or Sumsub) can be mapped into this shape without changing the API or database.

## Tests

- `services/indexer/test/projection.test.ts` — idempotency and rebuild equivalence with synthetic decoded events.
- `services/api/test/api.test.ts` — reads, webhook auth/status mapping, document hash validation.
- `services/keeper/test/keeper.test.ts` — late/default thresholds.
- Live smoke: `node services/indexer/src/main.ts once` ingested 8 events from the local chain.

## Testnet wiring

`infra/env/testnet.env` points the API, indexer and keeper at Stellar testnet. The indexer has replayed testnet events into Postgres and the public page shows the two deployed pools. KYC statuses for the demo wallets were seeded through the provider-neutral webhook. Invoices and epoch rows appear once the dry run executes onchain flows.

## Known gaps

- Live replay has not yet been compared field-by-field with direct contract state.
- TTL extension is reported but not yet submitted as an unsigned XDR.
- The public track-record app now reads these endpoints (P3.5); the authenticated apps are still Phase 3 work.
- Audit findings (P2.7) cannot be fixed until an auditor is engaged.
