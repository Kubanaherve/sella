#!/usr/bin/env bash
# Applies every migration in supabase/migrations to a THROWAWAY local Postgres
# cluster and runs the SQL checks in scripts/security/tests.
#
# It never connects to Supabase. The cluster listens on a private Unix socket
# only (no TCP), lives in a temp directory, and is deleted on exit.
#
# Usage:
#   scripts/security/local-db.sh            apply migrations, run tests, tear down
#   scripts/security/local-db.sh --report   also print the policy and grant report
#   scripts/security/local-db.sh --keep     leave the cluster running and print how to connect
#   scripts/security/local-db.sh --until=20261121143000
#                                           stop after that migration, to see how the
#                                           tests judge an older schema
#
# Requires local PostgreSQL binaries (initdb, pg_ctl, psql) with pgcrypto.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HERE="$ROOT/scripts/security"
REPORT=0
KEEP=0
UNTIL=""
for arg in "$@"; do
  case "$arg" in
    --report) REPORT=1 ;;
    --keep) KEEP=1 ;;
    --until=*) UNTIL="${arg#--until=}" ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

for bin in initdb pg_ctl psql; do
  command -v "$bin" >/dev/null || { echo "missing $bin (install PostgreSQL locally)" >&2; exit 2; }
done

# Unix socket paths are limited to ~100 bytes; macOS $TMPDIR is too long.
WORK="$(mktemp -d /tmp/sella-pg.XXXXXX)"
DATA="$WORK/data"
SOCK="$WORK"
LOG="$WORK/postgres.log"

cleanup() {
  if [ "$KEEP" -eq 1 ]; then
    echo
    echo "Cluster left running. Connect with:"
    echo "  psql -h $SOCK -U postgres -d sella"
    echo "Stop and delete with:"
    echo "  pg_ctl -D $DATA stop -m immediate && rm -rf $WORK"
    return
  fi
  pg_ctl -D "$DATA" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

initdb -D "$DATA" -U postgres -A trust --locale=C -E UTF8 >/dev/null
pg_ctl -D "$DATA" -l "$LOG" -w \
  -o "-c listen_addresses='' -c unix_socket_directories='$SOCK' -c fsync=off" start >/dev/null

PSQL=(psql -X -q -h "$SOCK" -U postgres -v ON_ERROR_STOP=1)
"${PSQL[@]}" -d postgres -c "CREATE DATABASE sella" >/dev/null
PSQL+=(-d sella)

"${PSQL[@]}" -f "$HERE/supabase-shim.sql" >/dev/null

# docs/PRODUCTION.md: a production project starts at this migration. The older
# files (Jan-2026 open-RLS schema, workspace billing) must not be applied.
BASELINE="20261112010000"

failed=0
echo "== migrations (production baseline: $BASELINE and later)"
for file in "$ROOT"/supabase/migrations/*.sql; do
  name="$(basename "$file")"
  if [[ "${name%%_*}" < "$BASELINE" ]]; then
    echo "  skip  $name (legacy, not part of production)"
    continue
  fi
  if [ -n "$UNTIL" ] && [[ "${name%%_*}" > "$UNTIL" ]]; then
    echo "  skip  $name (after --until=$UNTIL)"
    continue
  fi
  # One transaction per file: a failing migration leaves nothing half-applied.
  if out="$("${PSQL[@]}" --single-transaction -f "$file" 2>&1 >/dev/null)"; then
    echo "  ok    $name"
  else
    failed=$((failed + 1))
    echo "  FAIL  $name"
    echo "$out" | grep -E "ERROR|FATAL" | head -3 | sed 's/^/          /'
  fi
done

if [ "$REPORT" -eq 1 ]; then
  echo
  "${PSQL[@]}" -f "$HERE/report.sql"
fi

echo
echo "== tests"
for file in "$HERE"/tests/*.sql; do
  [ -e "$file" ] || { echo "  (none)"; break; }
  name="$(basename "$file")"
  if out="$("${PSQL[@]}" -f "$file" 2>&1)"; then
    echo "  pass  $name"
  else
    failed=$((failed + 1))
    echo "  FAIL  $name"
    echo "$out" | grep -E "ERROR|FATAL|FAILED" | head -5 | sed 's/^/          /'
  fi
done

echo
if [ "$failed" -gt 0 ]; then
  echo "$failed step(s) failed"
  exit 1
fi
echo "all steps passed"
