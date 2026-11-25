# indexer

Reads Stellar RPC events and projects pools, invoices, positions, requests and stats into Postgres. Idempotent and replayable: `rebuild` truncates projections and replays from ledger 0. The chain remains the source of truth. Planned in P2.2.
