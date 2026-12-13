#!/usr/bin/env bash
# Runs supabase/schema.sql + platform.sql + card_reports.sql and their behaviour tests against a
# throwaway database. Needs psql and a Postgres reachable via PG* env vars
# (CI: a postgres service container).
set -euo pipefail
cd "$(dirname "$0")/.."
db="platform_test_$$"
psql -v ON_ERROR_STOP=1 -qc "create database $db"
trap 'psql -qc "drop database if exists $db" >/dev/null' EXIT
for f in supabase/tests/stubs.sql supabase/schema.sql supabase/platform.sql supabase/card_reports.sql supabase/tests/platform_test.sql supabase/tests/card_reports_test.sql; do
  if ! out=$(psql -v ON_ERROR_STOP=1 -q -d "$db" -f "$f" 2>&1); then
    echo "$out"; echo "FAILED: $f"; exit 1
  fi
  grep -v -E 'NOTICE|WARNING|HINT' <<<"$out" || true
done
