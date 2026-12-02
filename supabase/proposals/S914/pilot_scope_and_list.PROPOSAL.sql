-- NEXA S9.14 — PROPOSAL ONLY (NOT APPLIED to any hosted project; not under supabase/migrations on purpose).
-- Purpose: make the individual pilot scope of remote TEXT preservation a SERVER decision, not a client flag/hash, and give the owner a server-side list of preserved encounters.
--   1. nexa_assist.pilot_enrollment : who may receive/keep an 'assistance' grant (RLS forced, no API privilege; managed only by the project owner role via SQL/dashboard).
--   2. nexa_assist.pilot_ok(owner)  : true while an enrollment exists and is not revoked.
--   3. nexa_assist.live_grant       : a grant is live only while the owner is enrolled => un-enrolling stops appends IMMEDIATELY (records already written stay; reads keep working).
--   4. public.nexa_assist_issue     : denies with PILOT_NOT_ENROLLED before issuing (the denial is an audited event row, like every other denial).
--   5. public.nexa_capture_list(n)  : the caller's preserved encounters (id, count, first/last time, head digest). Never accepts an owner argument; auth.uid() only.
-- Nothing is deleted or rewritten; records, attestations, grants and events stay immutable. Rollback (non-destructive): un-enroll everyone and/or re-apply the previous bodies of live_grant/nexa_assist_issue from the M1 migration.
-- Apply only with explicit authorization, in a transaction, after the lab test tests/nexa-s914-individual-lab.e2e.cjs passes on the exact text.
BEGIN;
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
  IF NOT nexa_assist.pilot_ok(me) THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'PILOT_NOT_ENROLLED'); END IF;   -- S9.14: server-side pilot scope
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
DO $v$ BEGIN
  IF has_function_privilege('anon','public.nexa_capture_list(integer)','EXECUTE') OR has_function_privilege('service_role','public.nexa_capture_list(integer)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.nexa_capture_list(integer)','EXECUTE') THEN RAISE EXCEPTION 'S914_ACL_VERIFICATION_FAILED:list'; END IF;
  IF has_table_privilege('authenticated','nexa_assist.pilot_enrollment','SELECT') OR has_table_privilege('anon','nexa_assist.pilot_enrollment','SELECT') OR has_table_privilege('service_role','nexa_assist.pilot_enrollment','SELECT')
     OR NOT (SELECT relforcerowsecurity FROM pg_class WHERE oid='nexa_assist.pilot_enrollment'::regclass) THEN RAISE EXCEPTION 'S914_ACL_VERIFICATION_FAILED:enrollment'; END IF;
END $v$;
COMMIT;
