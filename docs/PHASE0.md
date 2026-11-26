# Phase 0 — findings and pinned versions

Status: complete (technical work). This records the decisions and environment facts established before contract implementation.

## Smoke test — done

A minimal `hello` contract built with `stellar contract build`, deployed to the local network and invoked with a signed transaction that was submitted successfully.

- Build: `wasm32v1-none` release wasm, 626 bytes, hash `d7069d882d3d391fe0771bc41542566182e5636e0883c58e2681d7c305a9df6a`
- Deployed contract: `CBLZUBEB6AKIOSUAY5S3LI35Y4H4MLT44ZF3BHCADLJF3HT6XLH6RBB7` (local alias `hello`)
- Dev identity: `GBEMVGGJN4DUTUSIRLOWEH5JZGLAASJ6GP2JFRBJN2EHZOV73PJMDMEO` (test-only, local network)
- RPC `getHealth`: healthy

**Important for Phase 1:** Soroban contracts must declare `#![no_std]`; the `wasm32v1-none` target has no `std`. Build with `stellar contract build`, not `cargo build`. The smoke-test crate lives outside the repo and is not part of the project.


## Installed / available

| Tool | Version | Notes |
| --- | --- | --- |
| Rust (`rustc`, `cargo`) | 1.93.0 | Already installed; meets stellar-cli 30 MSRV 1.93.0 |
| `wasm32v1-none` target | installed | Required by Soroban; already present |
| Node | 24.15.0 | Matches `.nvmrc` |
| pnpm | 10.10.0 | Matches `packageManager` |
| `stellar` CLI | **30.0.1** | Installed via `brew install stellar-cli` |
| `stellar-xdr` | 30.0.0 | Ships with the CLI |
| Postgres | 16.x | Installed via `brew install postgresql@16` (keg-only) |
| Apple `container` CLI | 1.7.1 | Installed via `brew install container`; used as the local chain engine |

Pinned contract SDK: **`soroban-sdk = 29.0.1`** — the mainnet-recommended SDK for Protocol 30. SDK 30.0.0 is not yet audited and is listed for testnet, so we do not use it for a mainnet-bound contract. Build with `stellar contract build`, not `cargo build`; CLI 30.0.1 can build SDK 29 contracts.

## D6 decision: own the share math

**Do not depend on OpenZeppelin Stellar Contracts.** Reasons:

1. **SDK lock-in.** `stellar-tokens`, `stellar-access` and `stellar-contract-utils` at v0.8.0 depend on `soroban-sdk = 28.0.0`. Soroban only supports the two latest majors (29 and 30) for security fixes. Pinning to 28 to use OZ would put a mainnet-bound contract on an unsupported SDK.
2. **Wrong vault model.** OZ's `Vault` is synchronous ERC-4626: it derives `total_assets` from the underlying token balance *held by the vault contract* and its high-level `deposit`/`withdraw` move real tokens. Our design has one `pool` holding cash and two tranche vaults that are share ledgers over the same cash and invoices. The OZ module's share conversion can be learned from, but its asset accounting cannot be used as-is.
3. **No Soroban ERC-7540.** OpenZeppelin's ERC-7540 request-lifecycle documentation is for the Solidity community contracts, not Soroban. There is no drop-in async vault module to adopt.
4. **Auditability.** The OZ release notes state the suite has not been audited. Owning a small, well-tested math/role/pause surface is a better audit target than adapting a large general-purpose library.

What we take from OZ (as a specification, not a dependency):

- virtual decimals offset to blunt inflation/precision attacks,
- rounding direction: deposit and redeem round down; mint and withdraw round up,
- explicit rejection of deposits that would mint zero shares and redemptions that would return zero assets,
- "low-level functions have no authorization" — access control must be added at our layer.

SEP-41 token behaviour, allowlist, pausing and role checks will be implemented directly in `tranche_vault` / `shared`, with the reference model as the numeric oracle.

## Local chain

The CLI's `stellar container start local --engine apple-container` runs a full local network (node, RPC, friendbot) without Docker Desktop. Configure once:

```sh
stellar container use apple-container
stellar container start local
stellar network use local
stellar keys generate dev --network local --fund
```

`infra/docker-compose.yml` remains as an alternative for Docker users; the `stellar container` path is the default on this machine.

## Decision gates

All Phase 0 gates are closed:

- **D1** — confirmed: PRD waterfall (shortfall eats seller holdback, then fees, then income, then principal).
- **D3** — confirmed: mock USDT with 7 decimals plus a second test asset for acceptance.
- **D5** — confirmed for testnet: three test-only identities generated in the Stellar CLI keyring (`admin-a`, `admin-b`, `admin-c`), threshold 2. Public addresses recorded in `infra/env/.env.testnet.example`; secrets are not in the repo. Mainnet keys remain a separate gate.

D2 (KYC provider) is deliberately deferred to the Phase 2 gate.
