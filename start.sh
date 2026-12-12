#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x node_modules/.bin/next || ! -x node_modules/.bin/tsx || pnpm-lock.yaml -nt node_modules/.yupin-installed ]]; then
  echo "Устанавливаю зависимости через pnpm…"
  pnpm install --frozen-lockfile
  touch node_modules/.yupin-installed
fi
if [[ -z ${DATABASE_URL:-} ]]; then
  echo "Проверяю локальную базу и каталог…"
  node_modules/.bin/tsx scripts/migrate-django.ts --if-empty
  node_modules/.bin/tsx scripts/seed.ts
fi
exec node_modules/.bin/next dev --hostname 127.0.0.1 --port "${PORT:-8000}"
