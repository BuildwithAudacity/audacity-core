#!/usr/bin/env bash
# Start the local Stellar network and a funded dev identity.
# Requires stellar-cli 30+ and Apple's `container` CLI on macOS 26+.
set -euo pipefail

stellar container use apple-container
stellar container start local --engine apple-container --cpus 2 --memory 2g
stellar network use local

# Idempotent for the common case where the dev key already exists.
if ! stellar keys address dev >/dev/null 2>&1; then
  stellar keys generate dev --network local --fund
fi

echo "Local network: $(stellar network ls | grep -i local || true)"
echo "Dev address:   $(stellar keys address dev)"
echo "RPC health:    $(curl -s -X POST http://localhost:8000/rpc -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}')"
