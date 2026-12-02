-- NEXA S9.14 — FINAL MIGRATION CANDIDATE (NOT APPLIED to any hosted project; deliberately NOT under supabase/migrations).
-- Individual pilot scope for remote TEXT preservation decided BY THE SERVER, plus the owner's own listing of preserved encounters.
--   1 nexa_assist.pilot_enrollment  who may attest/receive/keep an 'assistance' grant (RLS forced, no API privilege; managed only by the database owner role)
--   2 nexa_assist.pilot_ok(owner)   enrolled and not revoked
--   3 nexa_assist.live_grant        a grant is live only while the owner is enrolled (un-enrolling blocks appends immediately; written records stay, reads/verify/list keep working)
--   4 public.nexa_assist_issue      refuses non-enrolled callers (PILOT_NOT_ENROLLED); never-enrolled callers leave NO row
--   5 public.nexa_assist_attest     writes nothing for non-enrolled callers
--   6 public.nexa_capture_list(n)   the caller's own preserved encounters (auth.uid() only; no owner argument; limit clamped 1..200)
-- Preserved: every table/row, immutability triggers, ACLs of the M1/M2 wrappers (CREATE OR REPLACE keeps grants; re-verified below). Non-pilot physicians: unaffected (no client calls these functions while the flags are off; with STRICT off no Edge path requires a grant).
-- Rollback (non destructive): rollback.S914.NON-DESTRUCTIVE.sql, or simply set revoked_at on enrollments.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s';
CREATE TABLE nexa_assist.pilot_enrollment (
  owner_id uuid PRIMARY KEY,
  scope text NOT NULL DEFAULT 'remote_text_preservation' CHECK (scope = 'remote_text_preservation'),
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  note text CHECK (note IS NULL OR length(note) <= 200)
);
ALTER TABLE nexa_assist.pilot_enrollment ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexa_assist.pilot_enrollment FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nexa_assist.pilot_enrollment FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION nexa_assist.pilot_ok(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
  SELECT EXISTS (SELECT 1 FROM nexa_assist.pilot_enrollment e WHERE e.owner_id = p_owner AND e.revoked_at IS NULL AND e.scope = 'remote_text_preservation') $$;
REVOKE ALL ON FUNCTION nexa_assist.pilot_ok(uuid) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION nexa_assist.live_grant(p_owner uuid, p_enc uuid, p_purpose text) RETURNS nexa_assist.grants LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
  SELECT g FROM nexa_assist.grants g WHERE g.owner_id=p_owner AND g.encounter_id=p_enc AND g.purpose=p_purpose AND g.revoked_at IS NULL
    AND g.expires_at > statement_timestamp() AND nexa_assist.active(p_owner) AND nexa_assist.pilot_ok(p_owner) ORDER BY g.issued_at DESC LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.nexa_assist_issue(p_encounter uuid, p_purpose text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE me uuid := nexa_assist.me(); g nexa_assist.grants; aid uuid;
BEGIN
  IF p_encounter IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF p_purpose IS NULL OR p_purpose NOT IN ('assistance','clinical_backup') THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'PURPOSE_NOT_ISSUABLE'); END IF;
  IF NOT nexa_assist.active(me) THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'CLINICAL_ACCESS_REQUIRED'); END IF;
  IF NOT nexa_assist.pilot_ok(me) THEN   -- S9.14: server-side pilot scope. Never-enrolled callers get a plain refusal and write NOTHING (no immutable-row spam); previously enrolled (revoked) callers get an audited denial.
    IF EXISTS (SELECT 1 FROM nexa_assist.pilot_enrollment e WHERE e.owner_id = me) THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'PILOT_NOT_ENROLLED'); END IF;
    RETURN jsonb_build_object('authorized',false,'reason','PILOT_NOT_ENROLLED','external_ai_authorized',false);
  END IF;
  SELECT attestation_id INTO aid FROM nexa_assist.attestations WHERE owner_id=me AND encounter_id=p_encounter ORDER BY recorded_at DESC LIMIT 1;
  IF aid IS NULL THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'ATTESTATION_REQUIRED'); END IF;
  IF p_purpose='clinical_backup' AND (nexa_assist.live_grant(me,p_encounter,'assistance')).grant_id IS NULL THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'ASSISTANCE_GRANT_REQUIRED'); END IF;
  g := nexa_assist.live_grant(me,p_encounter,p_purpose);
  IF g.grant_id IS NULL AND EXISTS (SELECT 1 FROM nexa_assist.grants WHERE owner_id=me AND encounter_id=p_encounter AND revoked_at IS NOT NULL AND revoked_by IS DISTINCT FROM me::text) THEN
    RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'GRANT_REVOKED_BY_REVIEW');
  END IF;
  IF g.grant_id IS NULL THEN
    INSERT INTO nexa_assist.grants(owner_id,encounter_id,purpose,attestation_id,policy_version,expires_at)
      VALUES (me,p_encounter,p_purpose,aid,'assist-policy-v515-candidate',statement_timestamp()+interval '12 hours') RETURNING * INTO g;
    INSERT INTO nexa_assist.events(actor,encounter_id,kind,purpose,outcome) VALUES (me,p_encounter,'issue',p_purpose,'issued');
  END IF;
  RETURN jsonb_build_object('authorized',true,'grant_id',g.grant_id,'owner_id',g.owner_id,'purpose',g.purpose,'encounter_id',g.encounter_id,'expires_at',g.expires_at,'server_now',statement_timestamp(),'policy_version',g.policy_version,'external_ai_authorized',false);
END $$;
CREATE OR REPLACE FUNCTION public.nexa_assist_attest(p_encounter uuid, p_statement_digest text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE me uuid := nexa_assist.me(); aid uuid;
BEGIN
  IF p_encounter IS NULL OR p_statement_digest IS NULL OR p_statement_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF NOT nexa_assist.active(me) THEN RETURN nexa_assist.deny(me,p_encounter,'attest',NULL,'CLINICAL_ACCESS_REQUIRED'); END IF;
  IF NOT nexa_assist.pilot_ok(me) THEN RETURN jsonb_build_object('evidence_only',true,'recorded',false,'reason','PILOT_NOT_ENROLLED','external_ai_authorized',false); END IF;   -- S9.14: nothing is written for callers outside the pilot
  INSERT INTO nexa_assist.attestations(owner_id,encounter_id,statement_digest) VALUES (me,p_encounter,p_statement_digest) ON CONFLICT DO NOTHING;
  SELECT attestation_id INTO aid FROM nexa_assist.attestations WHERE owner_id=me AND encounter_id=p_encounter AND statement_digest=p_statement_digest;
  INSERT INTO nexa_assist.events(actor,encounter_id,kind,outcome) VALUES (me,p_encounter,'attest','recorded');
  RETURN jsonb_build_object('attestation_id',aid,'evidence_only',true,'external_ai_authorized',false);
END $$;
CREATE FUNCTION nexa_capture.list_mine(p_limit integer) RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO pg_catalog AS $$
  SELECT coalesce(jsonb_agg(x ORDER BY x->>'last_at' DESC), '[]'::jsonb) FROM (
    SELECT jsonb_build_object('encounter_id', r.encounter_id, 'records', count(*), 'first_at', min(r.recorded_at), 'last_at', max(r.recorded_at),
           'head_digest', (array_agg(r.record_digest ORDER BY r.seq DESC))[1]) AS x
    FROM nexa_capture.records r WHERE r.owner_id = nexa_assist.me() GROUP BY r.encounter_id
    ORDER BY max(r.recorded_at) DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)) q $$;
REVOKE ALL ON FUNCTION nexa_capture.list_mine(integer) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.nexa_capture_list(p_limit integer DEFAULT 50) RETURNS jsonb LANGUAGE sql SECURITY DEFINER STABLE SET search_path TO pg_catalog AS $$ SELECT nexa_capture.list_mine(p_limit) $$;
REVOKE ALL ON FUNCTION public.nexa_capture_list(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.nexa_capture_list(integer) TO authenticated;
-- fail-closed verification: any deviation aborts the WHOLE transaction (nothing is applied)
DO $v$
DECLARE r text; bad text := ''; f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.nexa_capture_list(integer)','public.nexa_assist_issue(uuid,text)','public.nexa_assist_attest(uuid,text)','public.nexa_assist_verify(uuid,text)','public.nexa_assist_revoke(uuid,text)','public.nexa_capture_append(uuid,text,jsonb,bigint)','public.nexa_capture_read_chain(uuid)','public.nexa_capture_verify_chain(uuid)'] LOOP
    IF has_function_privilege('anon',f,'EXECUTE') OR has_function_privilege('service_role',f,'EXECUTE') OR has_function_privilege('public',f,'EXECUTE') THEN bad := bad||' EXEC_OPEN:'||f; END IF;
    IF NOT has_function_privilege('authenticated',f,'EXECUTE') THEN bad := bad||' EXEC_MISSING:'||f; END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_function_privilege(r,'nexa_assist.pilot_ok(uuid)','EXECUTE') OR has_function_privilege(r,'nexa_assist.live_grant(uuid,uuid,text)','EXECUTE') OR has_function_privilege(r,'nexa_capture.list_mine(integer)','EXECUTE') THEN bad := bad||' INNER_EXEC:'||r; END IF;
    IF has_table_privilege(r,'nexa_assist.pilot_enrollment','SELECT,INSERT,UPDATE,DELETE') THEN bad := bad||' ENROLLMENT_TABLE:'||r; END IF;
    IF has_schema_privilege(r,'nexa_assist','USAGE') OR has_schema_privilege(r,'nexa_capture','USAGE') THEN bad := bad||' SCHEMA:'||r; END IF;
  END LOOP;
  IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='nexa_assist.pilot_enrollment'::regclass) THEN bad := bad||' RLS_ENROLLMENT'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgrelid='nexa_capture.records'::regclass AND tgname='records_immutable' AND NOT tgisinternal) <> 1 THEN bad := bad||' IMMUTABLE_TRIGGER'; END IF;
  IF bad <> '' THEN RAISE EXCEPTION 'S914_VERIFICATION_FAILED:%', bad; END IF;
END $v$;
COMMIT;
