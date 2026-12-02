-- NEXA S10.1 — read-only monitoring of remote text preservation. Aggregates only; no payloads.
-- Run: supabase db query --remote=<ref> --read-only -f ops/s101/preservation-monitoring.sql
select 'records_total' k, count(*)::text v from nexa_capture.records
union all select 'records_last_24h', count(*)::text from nexa_capture.records where recorded_at > now()-interval '24 hours'
union all select 'newest_record_age_min', coalesce(round(extract(epoch from now()-max(recorded_at))/60)::text,'none') from nexa_capture.records
-- chain integrity hint: seq is 1..n per (owner,encounter); a mismatch means gap/duplicate (expected 0)
union all select 'chains_with_seq_gap', count(*)::text from (select 1 from nexa_capture.records group by owner_id,encounter_id having max(seq)<>count(*) or min(seq)<>1) g
union all select 'events_denied_24h', count(*)::text from nexa_assist.events where at > now()-interval '24 hours' and outcome like 'den%'
union all select 'events_by_outcome_24h:'||outcome, count(*)::text from nexa_assist.events where at > now()-interval '24 hours' group by outcome
union all select 'grants_live_now', count(*)::text from nexa_assist.grants where revoked_at is null and expires_at > now()
union all select 'pilot_enrolled_active', count(*)::text from nexa_assist.pilot_enrollment where revoked_at is null
-- alert thresholds (owner decides): denied>20/24h, chains_with_seq_gap>0, newest_record_age_min > 60 while a pilot session is open
;
