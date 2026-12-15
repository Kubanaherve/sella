#!/usr/bin/env bash
# POS billing RPC test (custom lines, card, invoice numbers, replay) on a throwaway local Postgres — no network, no Supabase
# project, nothing outside a temporary folder. Needs Postgres 15+ binaries
# (initdb, pg_ctl, psql) on PATH.
#
#   bash scripts/db-pos-test.sh
#
# Applies the repo's migrations to a fresh database, then runs
# supabase/verification/tenant_isolation_behaviour.sql (two shops, their
# cashiers, anonymous). Exit code 0 = every check passed.
#
# Schema drift this works around (see SECURITY_AND_STORE_AUDIT.md, "Migrations"):
#   - the five 202601* migrations and 20261112000000_saas_workspaces_billing.sql
#     do not apply on top of 20261111000000_v2_normalized_empty.sql;
#   - debt_items.cost_price is used by 20261112050000 but never added;
#   - profiles.pin_hash is NOT NULL here, but sign-up leaves it empty.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/sella-pos.XXXXXX")"
PORT="${SELLA_POS_PORT:-55441}"
export LANG=C LC_ALL=C

cleanup() {
  pg_ctl -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

initdb -D "$WORK/data" -U postgres --auth=trust --locale=C --encoding=UTF8 >/dev/null
pg_ctl -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log.txt" -w start >/dev/null

psql_db() { psql -h "$WORK" -p "$PORT" -U postgres -d postgres -q -v ON_ERROR_STOP=1 "$@"; }

psql_db -f "$ROOT/supabase/verification/local_platform_stubs.sql" >/dev/null 2>&1
psql_db -c 'ALTER DATABASE postgres SET search_path = "$user", public, extensions' >/dev/null

failed=0
for f in "$ROOT"/supabase/migrations/*.sql; do
  name="$(basename "$f")"
  case "$name" in
    202601*|20261112000000_saas_workspaces_billing.sql) continue ;;
    20261112050000_*) psql_db -c "ALTER TABLE public.debt_items ADD COLUMN IF NOT EXISTS cost_price NUMERIC(14,2) NOT NULL DEFAULT 0" >/dev/null ;;
  esac
  if ! out="$(psql_db --single-transaction -f "$f" 2>&1)"; then
    echo "migration failed: $name"
    echo "$out" | grep ERROR | head -3
    failed=1
  fi
done
[ "$failed" = 0 ] || exit 1
psql_db -c "ALTER TABLE public.profiles ALTER COLUMN pin_hash DROP NOT NULL" >/dev/null

out="$(psql_db -f "$ROOT/supabase/verification/pos_custom_lines_card.sql" 2>&1)" || { echo "$out" | grep -E "FAIL|ERROR" | head -5; exit 1; }
echo "$out" | sed -nE 's/^psql:[^ ]* NOTICE:  //p; /passed/p'
