# infra

Local chain, Postgres and environment templates. Nothing to deploy yet.

- **Local chain on this machine:** `stellar container start local --engine apple-container` (Apple `container` CLI, no Docker Desktop). `scripts/dev-up.sh` wraps it.
- `docker-compose.yml` — alternative for Docker users: Postgres + Stellar Quickstart (versions pinned in P0.3)
- `env/*.example` — variable names per environment; copy to `.env` locally, never commit real values

Mainnet uses the same artifacts as testnet with different config values. See [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) §8.
