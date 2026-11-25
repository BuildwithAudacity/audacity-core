# Why multi-pool capability, when the PRD says "one pool at a time"

## The question

The PRD says: *"The MVP covers one asset class (freight invoices), one pool asset at launch (USDT), and one pool at a time."* So why did I say the reference model's single-pool assumption needs upgrading? Is that scope creep?

Short answer: there is no contradiction. **"One pool at a time" is an operational scope for the pilot, not a statement about the contract architecture.** The PRD separately requires the contracts to support multiple pool instances. The two claims are compatible, and treating the first as the second would create a mainnet rewrite.

## Three different things the phrase could mean

| Layer | What it means | PRD position |
| --- | --- | --- |
| **Operational scope** | At launch, AudaCity runs one pool (Freight Pool I) and exposes one asset class. | Yes — this is what "one pool at a time" means. |
| **Contract capability** | The deployed contracts can create, address and isolate more than one pool instance. | Required — see evidence below. |
| **Acceptance fixture** | The recorded testnet dry run actually creates two pools, in two assets. | Explicitly required. |

The reference model currently covers the *economics* of one pool instance. That is sufficient for validating the waterfall and tranche math, but not for validating the contract architecture the PRD describes.

## Evidence in the PRD

| PRD statement (section) | What it implies |
| --- | --- |
| "one pool at a time" (Scope) | Launch scope, not a cap on the system. |
| "Per-pool values are parameters set at pool creation, never constants in code" (Assumptions) | If only one pool could ever exist, these could be constants. The explicit prohibition only makes sense with multiple, differently-configured pools. |
| "Admin-managed list; one asset per pool" (Assumptions) | Different pools can hold different assets; "one asset per pool" is a constraint *within* a pool. |
| "An originator can only touch its own pool" (Users and roles) | A multi-tenancy rule. With exactly one pool it is vacuous. |
| "A second register with the same key fails, in any pool" (Invoice record) | Duplicate detection is global across pools, so `invoice_registry` is shared and must know which pool an invoice came from. |
| "`pool_factory`: deploys pools and their two tranche vaults from stored wasm hashes; keeps the pool list" (Contracts) | The factory exists precisely to deploy multiple pools and track them. A single hard-coded pool would make the factory pointless. |
| "`remove_asset(asset)`: removal blocks new pools only" (Key functions) | Existing pools keep running while new ones are constrained — inherently plural. |
| "The same contracts later serve outside originators like Vendorcredit and Finceptive" (Overview) | New originators are added by creating new pools, not by redeploying or rewriting contracts. |
| "Admin adds mock USDT and a second test asset, and creates a pool in each" (Acceptance criteria) | The acceptance run itself instantiates two pools. |

That is nine independent signals. A single-pool-only contract design would satisfy the first and contradict the other eight.

## Why this matters for mainnet readiness

The PRD's non-functional requirement says mainnet is *"the same code goes live after an audit and a config change, with no rewrite."*

If pool identity, asset or originator scope are baked into singleton state, then onboarding Vendorcredit means a code change, a second audit and a new deployment. That is exactly the rewrite the PRD rules out. Building the multi-pool seams now is cheap; retrofitting them after an audit is not.

## What "multi-pool" does **not** mean

I am not proposing a general multi-asset marketplace. Explicitly out of scope:

- No cross-pool netting, shared liquidity or transfers of positions between pools.
- No more than two pools in any test or demo run (the acceptance fixture).
- No additional asset class beyond the two test assets in the acceptance criteria.
- No new product features — this is a structural property of the contract, not a roadmap item.

## Concretely, what changes in the reference model

1. A shared `invoice_registry` object, with duplicate detection global across pools.
2. A factory-like creator that registers pools and enforces the supported-asset list.
3. `ReferencePool` instances carrying their own config, asset, vaults and originator, rather than one global pool.
4. Originator-scope checks: an originator can only call `fundInvoice` on its own pool.
5. A two-pool scenario replacing the single-pool full-cycle setup, annotated with which pool each invoice belongs to.

This is an upgrade inside P1.1/P1.7. It does not change phase order, dependencies or exit criteria in `TASK-BREAKDOWN.md`.

## If we decide *not* to upgrade the model

That is a legitimate choice. The consequences should be explicit:

- The model remains a valid oracle for **single-pool economics** — waterfall, tranche values, epoch close, loss order.
- Factory behaviour, pool isolation, cross-pool duplicate detection and per-pool asset config would be covered only by contract unit tests, not by differential comparison against the model.
- The two-pool acceptance criterion in P4.2 still has to be executed on testnet.
- Risk: a cross-pool bug could survive until the acceptance run, which is the most expensive place to find it.

## Decision requested

- **A (recommended):** upgrade the model to multi-pool before Phase 1, then use it as the differential oracle for the contracts.
- **B:** keep the single-pool model, accept the coverage gap, and validate multi-pool behaviour in contract tests and the P4.2 dry run only.

## Decision recorded

**Option A was chosen** (2026-11-25): the reference model is upgraded to multi-pool before Phase 1. This is tracked as D11 in [DECISIONS.md](./DECISIONS.md). The upgrade covers a shared registry, a factory-like pool creator, per-pool config/assets and originator isolation, and a two-pool scenario. It stays inside P1.1/P1.7 and does not change the phase structure beyond the agreed P1a/P1b split.
