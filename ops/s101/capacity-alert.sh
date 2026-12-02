#!/bin/zsh
# NEXA S10.1 — capacity check, run MANUALLY or from the owner's own cron/launchd (no new service, no cost).
# Prints OK/WARN/ALERT for DB size and growth of the preservation schemas. Thresholds default to the Supabase Free-tier 500 MB DB; override with env.
set -euo pipefail
REF=${NEXA_REF:-fmkrcieubrlltiggyauc}; LIMIT_MB=${NEXA_DB_LIMIT_MB:-500}; WARN=${NEXA_WARN_PCT:-60}; ALERT=${NEXA_ALERT_PCT:-80}
OUT=$(supabase db query --remote=$REF --read-only "select round(pg_database_size(current_database())/1048576.0,1) db_mb, (select coalesce(round(sum(pg_total_relation_size(c.oid))/1048576.0,2),0) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in ('nexa_capture','nexa_assist')) pres_mb" 2>/dev/null)
DB=$(echo "$OUT" | python3 -c "import sys,json;t=sys.stdin.read();print(json.loads(t[t.index('{'):])['rows'][0]['db_mb'])")
PRES=$(echo "$OUT" | python3 -c "import sys,json;t=sys.stdin.read();print(json.loads(t[t.index('{'):])['rows'][0]['pres_mb'])")
PCT=$(python3 -c "print(round($DB/$LIMIT_MB*100,1))")
LVL=OK; python3 -c "import sys;sys.exit(0 if $PCT>=$ALERT else 1)" && LVL=ALERT || { python3 -c "import sys;sys.exit(0 if $PCT>=$WARN else 1)" && LVL=WARN || true; }
echo "$LVL db=${DB}MB (${PCT}% of ${LIMIT_MB}MB assumed limit) preservation_schemas=${PRES}MB — confirm real plan limit in the Supabase dashboard"
[[ $LVL == ALERT ]] && exit 3 || exit 0
