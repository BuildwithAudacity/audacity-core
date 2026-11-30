# Test coverage and demo confidence

## Automated today

| Layer | Command | Covers |
| --- | --- | --- |
| Contracts | `pnpm contracts:test` | Unit, invariant, property and differential tests for pool math, registry, vault, factory and upgrade/migration |
| Shared model | `pnpm test` | Reference-model scenarios and reconciliation helpers |
| API | `pnpm --filter @audacity/api test` | 10 tests: reads, KYC webhook, document hashing, signature combine, reference validation, FX, **every Soroban argument type**, `/config`, `/positions`, `/requests`, `/health` |
| Indexer | `pnpm --filter @audacity/indexer test` | Event projection idempotency, including deposit-vs-withdraw labelling and repayment totals remaining unchanged on replay |
| Types | `pnpm --filter ./apps/* exec tsc --noEmit` | All four apps compile |
| Smoke | `pnpm smoke` | Runs all three above plus live `/health` lag and app-serving checks |

The argument-encoding test is the one that would have caught the `request_deposit` failure before manual testing. It asserts that a `Tranche` is encoded as a one-element vector of symbols, not a bare symbol.

## What is **not** automated

- Full browser flows driven by a real Varial wallet.
- Live testnet transaction submission for every button in every app.
- Hosted-server deployment, DNS, TLS and reverse-proxy routing.
- Indexer catch-up against a degraded public RPC (we do monitor lag via `/health`).

These need a **pre-demo smoke check**, not surprise discovery during the demo.

## Pre-demo smoke checklist

1. `curl -s localhost:3001/health` — lag should be 0–5 ledgers.
2. `pnpm --filter @audacity/api test` and `pnpm --filter @audacity/indexer test` — all green.
3. Open each app and confirm the expected labels are present.
4. Originator: register a fresh invoice → appears in admin review.
5. Admin: verify it → status becomes Verified and USDT value is non-zero.
6. Originator: draw the advance → row becomes Funded.
7. Investor: connect a KYC-approved, whitelisted wallet → Invest USDT succeeds at `/tx/build`.
8. Admin multisig: build/sign/combine a pause transaction.

Keep recording which of these were actually run before a demo. Automated tests reduce risk; they do not replace a five-minute smoke pass.
