# Audacity Receivables MVP

Onchain freight-invoice financing pool on Stellar/Soroban.

**New here? Start with [What are we building?](docs/WHAT-ARE-WE-BUILDING.md)** — a plain-language explainer for the whole team. Then [How to test it](docs/HOW-TO-TEST.md) and [Who does what](docs/ENTITY-FLOWS.md).

## Docs

- [PRD](docs/PRD.md) — product requirements (extracted from the source artifact)
- [Glossary](docs/GLOSSARY.md) — plain-language terms
- [Architecture](docs/ARCHITECTURE.md) — system shape, contract design, accounting model
- [Task breakdown](docs/TASK-BREAKDOWN.md) — phased tasks and exit criteria
- [Open decisions](docs/DECISIONS.md) — confirm before implementation
- [Reference model](docs/REFERENCE-MODEL.md) — how to run the chain-free demo validation
- [Multi-pool rationale](docs/MULTI-POOL-RATIONALE.md) — why the PRD's "one pool at a time" still requires multi-pool capability
- [Phase 2](docs/PHASE2.md) — indexer, API and keeper status
- [Phase 3](docs/PHASE3.md) — public, admin, originator and investor apps status
- [Acceptance](docs/ACCEPTANCE.md) — Phase 4 checklist and evidence status
- [Production readiness](docs/PRODUCTION-READINESS.md) — tracker for app, infra, security and audit gaps
- [Spreadsheet template](docs/SPREADSHEET-TEMPLATE.md) — independent epoch/invoice check for criterion 8
- [Audit package](audit/README.md) — scope, contract surface, invariants and test evidence
- [Testnet deployment](docs/TESTNET-DEPLOYMENT.md) — identities, multisig, asset and contract deployment runbook
- [Upgrades](docs/UPGRADE.md) — upgrade and storage-migration path tested on testnet

## Layout

```text
contracts/        Rust workspace: pool_factory, pool, tranche_vault, invoice_registry, shared
packages/         Shared TypeScript: shared types/config, contract SDK, UI kit
services/         api (unsigned tx builder), indexer (events -> Postgres), keeper (cron)
apps/             admin, originator, investor, public (Next.js)
infra/            docker-compose, env templates, deployment config
scripts/          dev and ops scripts
docs/             PRD, glossary, architecture, plan, decisions
```

## Prerequisites

Available: Rust 1.93 (`cargo`), Node 24, pnpm 10, git.

Needed in phase 0: `stellar` CLI, Docker (Stellar Quickstart + Postgres), Postgres client/server.

## Quick commands (once implemented)

```sh
pnpm install
pnpm build
pnpm test
cargo test --manifest-path contracts/Cargo.toml
docker compose -f infra/docker-compose.yml up -d
```
