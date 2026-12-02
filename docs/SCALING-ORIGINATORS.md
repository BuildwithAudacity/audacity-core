# Many originators, one product

## The current constraint

Today a pool has **one configured originator**. `fund_invoice` calls `cfg.originator.require_auth()`, so only that originator's key can release an advance from that pool.

That means the "one pool, many invoices" model we chose applies to **one originator's many invoices**. Hundreds of different originators cannot all fund from the same pool under the current contract — their invoices could be registered in the registry, but the pool would refuse to fund them.

This is deliberate for the MVP: it keeps the risk boundary, the auth check and the accounting simple and auditable.

## What already scales inside a pool

For a single originator with many invoices, the pool handles growth like this:

- Each invoice is its own accounting record, keyed by id, with its own advance, repayments, status and shipper.
- Invoice uniqueness is `(shipper_id, invoice_number, seller_ref)`, so duplicate submissions are rejected.
- Funding is gated by: approved shipper list, tenor limits, free cash, a per-shipper concentration cap, a minimum junior ratio and a global late-invoice threshold.
- When a late threshold is hit, **new funding pauses** across the pool while repayments and withdrawals still work.
- The public track record page groups results by originator, so performance stays visible even with many invoices.

## What breaks at hundreds of originators

1. **Auth** — only the configured originator can fund. Other originators would be blocked.
2. **Risk isolation** — one bad originator's invoices would share the same pool capital with everyone else. Only shipper-level concentration is capped today, not originator-level.
3. **Ops onboarding** — every originator needs a pool assignment, KYC/whitelist flow and monitoring.
4. **API reads** — `/invoices` returns all rows with no pagination; hundreds of originators means thousands of invoices and slow pages.

## Options

### A. One pool per originator (or per small cohort) — recommended next step

Use the factory to create a pool per originator, or per cohort of similar originators. This is **not** one pool per invoice: each pool still holds many invoices, keeps one accounting clock, and recycles capital. Investors choose which pools to back, and risk stays isolated.

This fits the current contract with no core change. The operational cost is more pools, but pool creation is programmatic through the factory.

### B. Allow multiple originators in one pool — contract change

Replace the single `originator` config with an allowlist, and require auth from the **invoice's originator** rather than a single pool-level address. Add per-originator caps so one originator cannot dominate the pool.

This is a real contract change and would need an audit before mainnet. It keeps investor UX to a single pool but increases contract complexity and shared risk.

### C. Fund-of-funds

One top-level pool allocates capital into per-originator sub-pools. Cleanest risk isolation, but the most complex accounting and governance. Not warranted for this stage.

## Verdict for the product

Short term: **many invoices per pool, one pool per originator/cohort**. That preserves the economics we designed — pooled risk across invoices, recycled capital, one epoch — while keeping each originator's risk contained.

Long term, if hundreds of originators need a single unified investment experience, move to option B after an audit, with explicit per-originator limits.

## Implementation status (local, not deployed)

Built and tested locally, intentionally **not pushed or deployed before the demo**:

- `infra/db/007_pool_originator_assignment.sql` — `pool_originators` table mapping each pool to one originator.
- `GET/POST/DELETE /originator-pools` — read, assign and unassign pools.
- `GET /pools?originator=<address>` — only that originator's pools.
- `GET /config` now includes `originatorPoolsByAddress`.
- `GET /invoices?limit=&offset=` — pagination (default 1000, max 5000).
- Originator app resolves pools from the connected wallet after reading `/config`.
- Admin console has an *Originator pool assignments* card to assign/remove pools.
- Multisig panel has **Create pool for originator**: builds `factory.create_pool(config, salt)`
  with the originator address in the contract config, using defaults from the current pool and
  a random 32-byte salt. It uses the same two-admin-signature flow as pause/upgrade.
- Fixed the shared transaction encoder: struct maps are now sorted by key (Soroban requirement)
  and `string` arguments are encoded as ScVal strings rather than symbols. Both were needed for
  `create_pool` to simulate successfully.

The deployed live stack is unchanged; these changes will be pushed and deployed after the demo.
