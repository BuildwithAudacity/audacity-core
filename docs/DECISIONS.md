# Open decisions

Questions the PRD leaves open, with a proposed default. Confirm or override before implementation starts.

| ID | Decision | Status | Proposed default | Impact if changed |
| --- | --- | --- | --- | --- |
| D1 | Who carries FX risk when naira weakens between funding and repayment? PRD calls this "a business decision still open". | **Decided: keep PRD waterfall** | Shortfall eats seller holdback first, then fees, then income, then principal. Document it explicitly to sellers. | Changes waterfall order and scenario tests; contract `post_repayment` logic. |
| D2 | KYC provider (Smile ID, Sumsub, other) | **Decided: abstract, defer** | Define a provider-neutral webhook/status model now; choose the concrete provider before app integration. | API webhook shape stays stable; app integration waits for the choice. |
| D3 | Testnet pool asset | **Decided** | Mock USDT issued by us on testnet, 7 decimals; second test asset for the two-pool acceptance criterion. | Contract config tests and deploy scripts. |
| D4 | Mainnet asset | Deferred to mainnet | USDT0 on Stellar, address/decimals from config. | Config only, by design. |
| D5 | Admin multisig signers (2-of-3 testnet) | **Done (testnet)** | Three test-only CLI identities plus a real 2-of-3 account `GBSRDFQ7DQBNCAR4HXAM7FBQCSRE33HHKSRVFC5JF256XUACOW3SBBAG`, configured in tx `47f487a16da0a0fd8e4cdb6846c82e8e13c4b34d01376ed2aea9fce089f93ea6` (ledger 5941053): 3 signers at weight 1, master weight 0, all thresholds 2. Verified on Horizon. Public addresses in `infra/env/.env.testnet.example`; secrets stay in the CLI keyring. Mainnet keys are a separate gate. | Deployment scripts and role setup. |
| D6 | OpenZeppelin Stellar vault module vs custom share math | **Decided: own the math** | Implement share math, SEP-41 token behaviour and role/pause logic ourselves in `shared`, guided by OpenZeppelin's published formulas and rounding rules. Do not take an OZ crate dependency. Rationale in [PHASE0.md](./PHASE0.md). | Keeps us on the latest supported Soroban SDK; avoids fighting a synchronous ERC-4626/vault-held-assets model that does not fit two tranche vaults over one pool. |
| D7 | Local chain for development | Open | Stellar Quickstart in Docker, pinned image; testnet for acceptance. | `infra/docker-compose.yml`. |
| D8 | Document store | Open | S3-compatible private bucket, encrypted at rest, SHA-256 returned to API. | API storage adapter. |
| D9 | Keeper cadence | Open | Daily, with an on-demand ops trigger; TTL top-up for open invoices. | Operational runbook and alerting. |
| D10 | Repo/history | Done | Single monorepo, pnpm + Rust workspace, one git repository. | — |
| D11 | Multi-pool capability in the reference model | **Decided: A** | Upgrade the model before Phase 1 to represent a shared registry, a factory, per-pool config/assets and originator isolation. Rationale in [MULTI-POOL-RATIONALE.md](./MULTI-POOL-RATIONALE.md). | Without it, factory/isolation/cross-pool duplicate detection can only be tested in contract unit tests and the P4.2 dry run. |
| D12 | Audit engagement timing | **Decided** | Engage after P1b stabilises, not at the end of Phase 4; close findings in P2.7/P3.7 and finalise in P4.5. | Reduces the risk of the audit becoming a terminal blocker. |
| D13 | Phase 1 structure | **Decided** | Split into P1a (foundations) and P1b (pool/epochs/accounting), with property tests interleaved. | Smaller reviewable chunks; earlier detection of accounting drift. |
| D14 | Wallet integration | **Decided: Varial SDK** | Use `@stellar/varial-sdk` (formerly `@stellar/freighter-api`) and the Varial browser extension. Confirmed with Stellar's announcement, Varial docs and the SDK repo: Freighter was renamed Varial on 2026-10-29; new integrations should use the Varial SDK. | Old package still works but receives no new methods; branding and new features are Varial-only. |
| D15 | Testnet admin authority | **Decided: faithful 2-of-3** | Create a real multisig account whose signers are `admin-a/b/c` with weight 1 and thresholds 2. Admin console will need two signatures per admin action. | More signing steps in the demo, but a faithful test of the D5 rule. |
| D16 | Test identity creation | **Decided: CLI then import** | Generate all demo identities in the Stellar CLI, fund with friendbot, then import into Varial where a wallet UI is needed. | Avoids manual wallet clicking while still allowing real wallet signing in the demo. |

Record decisions here as they are made; link the commit or discussion that closed them.
