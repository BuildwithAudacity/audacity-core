#!/usr/bin/env bash
# Pre-demo smoke check. Run from the repository root.
set -euo pipefail

cd "$(dirname "$0")/.."
set -a
. infra/env/testnet.env
set +a

echo "1/4  API tests"
pnpm --filter @audacity/api test >/dev/null

echo "2/4  Indexer tests"
pnpm --filter @audacity/indexer test >/dev/null

echo "3/4  App typechecks"
for app in public admin originator investor; do
  pnpm --filter "./apps/$app" exec tsc --noEmit
done

echo "4/4  Live service checks"
HEALTH=$(curl -sf http://localhost:3001/health)
LAG=$(printf '%s' "$HEALTH" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(String(JSON.parse(s).lag)))")
# Ledgers close about every 5s and the poller runs every 5s, so a small lag is
# normal. Allow it to settle before failing the check.
for attempt in 1 2 3 4 5; do
  [ "$LAG" -le 5 ] && break
  sleep 3
  LAG=$(curl -sf http://localhost:3001/health | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(String(JSON.parse(s).lag)))")
done
if [ "$LAG" -gt 5 ]; then
  echo "FAIL: indexer is $LAG ledgers behind after waiting" >&2
  exit 1
fi
curl -sf http://localhost:3001/config >/dev/null
for port in 3000 3011 3012 3013; do
  curl -sf "http://localhost:$port" >/dev/null || { echo "FAIL: app on port $port is not serving" >&2; exit 1; }
done

echo "SMOKE OK — lag $LAG ledgers"
