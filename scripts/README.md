# scripts

Dev and ops scripts.

Available:

- `dev-up.sh` — start the local Stellar network with Apple's `container` engine, select it as the default network and create a funded `dev` identity

Planned:

- `deploy-testnet.sh` — build and deploy the four contracts with config from `infra/env`
- `dry-run.sh` — drive the recorded acceptance run and capture ledger output
- `rebuild-index.sh` — replay events from ledger 0 and verify projections

