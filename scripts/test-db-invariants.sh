#!/usr/bin/env bash
# Offline DB invariants for audit_cases / consultation_history against a THROWAWAY local Postgres 16
# (unix socket under /tmp, listen_addresses=''). No network. Applies repo migrations + synthetic shims.
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=/opt/homebrew/opt/postgresql@16/bin
S=$(mktemp -d /tmp/s91pg.XXXXXX)
export LC_ALL=C LANG=C
cleanup(){ "$PGBIN/pg_ctl" -D "$S/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$S"; }
trap cleanup EXIT
"$PGBIN/initdb" -D "$S/data" -U postgres -A trust --locale=C >/dev/null
"$PGBIN/pg_ctl" -D "$S/data" -o "-c listen_addresses='' -k $S" -l "$S/log" -w start >/dev/null
P=("$PGBIN/psql" -h "$S" -U postgres -v ON_ERROR_STOP=1 -q -X)
"${P[@]}" -c "create database t" >/dev/null
P+=(-d t)
"${P[@]}" -f tests/s90-handler/pg/shims.sql
for m in 20260925195818_encounter_autosave_v18101 20260925200105_audit_auto_queue_v18101 20260925200350_audit_snapshot_prereq_v18101; do
  echo "apply real migration $m"; "${P[@]}" -f "supabase/migrations/$m.sql" >/dev/null
done
"${P[@]}" -f tests/s90-handler/pg/invariants.sql 2>&1 | grep -E "PASS|FAIL|ERROR" || true
