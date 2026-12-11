#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x node_modules/.bin/next || pnpm-lock.yaml -nt node_modules/.yupin-installed ]]; then
  pnpm install --frozen-lockfile
  touch node_modules/.yupin-installed
fi
if [[ -z ${DATABASE_URL:-} ]]; then
  pnpm migrate:django --if-empty
  pnpm seed
fi
exec pnpm dev --hostname 127.0.0.1 --port "${PORT:-8000}"
