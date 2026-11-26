#!/usr/bin/env bash
# Print the recorded testnet dry-run checklist. Each criterion must be evidenced
# with a tx hash / ledger range before the MVP is accepted.
set -euo pipefail

cat <<'EOF'
Audacity Receivables MVP — recorded testnet dry run
====================================================

Environment: testnet, mock USDT (7dp) + second test asset, 2-of-3 admin multisig.

 1. Admin adds mock USDT and a second test asset, creates a pool in each.
 2. Originator and two investors complete KYC; ops whitelists them in one batch;
    a non-whitelisted wallet is blocked.
 3. Deposits settle at epoch close into senior and junior vault shares.
 4. At least 5 invoices across 3 shippers registered, verified with a rate and
    funded; a duplicate and a rule-breaking invoice are rejected.
 5. Repayments run the waterfall; a worse FX rate reduces holdback before pool.
 6. One late invoice pauses funding; one default writes down junior first;
    a partial recovery flows back.
 7. Withdrawals settle from free cash and roll over when cash is short.
 8. Tranche values and share prices match the independent spreadsheet.
 9. Public page shows track record; indexer rebuilds the DB from events.

Useful commands
---------------
  stellar network use testnet
  pnpm --filter @audacity/indexer db:migrate
  pnpm --filter @audacity/indexer dev
  pnpm --filter @audacity/api dev
  pnpm --filter @audacity/keeper dev
  apps: public :3000, admin :3011, originator :3012, investor :3013

Evidence to capture per run: network, contract IDs, tx hashes, ledger range,
epoch snapshots (demo/epochs.csv), API responses and screenshots of the public page.
EOF
