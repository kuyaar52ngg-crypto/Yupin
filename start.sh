#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ ! -x .venv/bin/python ]]; then
    python3 -m venv .venv
fi
if ! .venv/bin/python -c 'import django, openpyxl, PIL, psycopg, defusedxml' >/dev/null 2>&1 || [[ requirements.txt -nt .venv/.yupin-installed ]]; then
    .venv/bin/python -m pip install -r requirements.txt
    touch .venv/.yupin-installed
fi
.venv/bin/python manage.py migrate --noinput
.venv/bin/python manage.py seed_demo
exec .venv/bin/python manage.py runserver "127.0.0.1:${PORT:-8000}" --noreload
