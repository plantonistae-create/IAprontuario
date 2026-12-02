#!/bin/zsh
# NEXA S10.1 — PREPARE individual pilot enrollment. INACTIVE: performs READ-ONLY checks, writes NOTHING to the database,
# and does not publish any config. Input: a local text file (one e-mail per line) kept OUTSIDE chat. No password/token/key is read or printed.
#   zsh ops/s101/enroll-prepare.sh ~/pilot-emails.txt
# Output: ~/.nexa-s915/prepared-plan.json (0600; hashes + exact confirm tokens only, no e-mails) and a PASS/FAIL line per physician.
set -euo pipefail
REF=${NEXA_REF:-fmkrcieubrlltiggyauc}; FILE="${1:?usage: enroll-prepare.sh <emails-file>}"
umask 077; mkdir -p ~/.nexa-s915; PLAN=~/.nexa-s915/prepared-plan.json; echo '[]' > $PLAN
present=$(supabase db query --remote=$REF --read-only "select to_regclass('nexa_assist.pilot_enrollment') is not null p" 2>/dev/null | grep -c true || true)
[[ "$present" -ge 1 ]] || { echo "ABORT: S9.14 migration not present"; exit 4; }
n=0; while IFS= read -r EMAIL; do
  [[ -z "$EMAIL" || "$EMAIL" == \#* ]] && continue
  [[ "$EMAIL" =~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' ]] || { echo "FAIL (format)"; continue; }
  R=$(supabase db query --remote=$REF --read-only "select u.id, p.access_status, p.clinical_access, (select count(*) from private.clinical_slots s where s.profile_id=u.id) slot, exists(select 1 from nexa_assist.pilot_enrollment e where e.owner_id=u.id and e.revoked_at is null) enrolled from auth.users u join public.profiles p on p.id=u.id where lower(u.email)=lower('$EMAIL')" 2>/dev/null)
  python3 - "$PLAN" "$R" <<'PY'
import sys,json,hashlib
plan,raw=sys.argv[1:];d=json.loads(raw[raw.index('{'):]);rows=d.get('rows',[])
if len(rows)!=1:print('FAIL (not found)');sys.exit(0)
r=rows[0];ok=r['access_status']=='active' and r['clinical_access'] and int(r['slot'])==1
h=hashlib.sha256(r['id'].lower().encode()).hexdigest()
print(('PASS' if ok else 'FAIL (profile not active/clinical/slot)'),'hash8=%s'%h[:8],'already_enrolled=%s'%r['enrolled'])
if ok:
  a=json.load(open(plan));a.append({'hash':h,'confirm':'INSCREVER-'+h[:8],'already_enrolled':r['enrolled']});json.dump(a,open(plan,'w'),indent=1)
PY
  n=$((n+1))
done < "$FILE"
echo "prepared $n line(s). Activation is a SEPARATE owner step: NEXA_S914_ENROLL_CONFIRM=<confirm> zsh S915-CLAUDE/enrollment/enroll-pilot.sh <email>; config via config/make-pilot-config.sh. Nothing was enrolled or published."
