#!/usr/bin/env bash
# Deploy the four role apps to Cloudflare Workers.
# Requires infra/env/deploy.env (gitignored) and the trucki cf profile.
set -euo pipefail

cd "$(dirname "$0")/.."
if [ ! -f infra/env/deploy.env ]; then
  echo "Missing infra/env/deploy.env — copy from infra/env/deploy.example.env" >&2
  exit 1
fi
set -a
. infra/env/deploy.env
set +a

for app in public admin originator investor home; do
  echo "Deploying audacity-$app"
  (
    cd "apps/$app"
    pnpm build:vinext
    pnpm deploy:vinext
  )
done
