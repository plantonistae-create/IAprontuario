-- NEXA S9.14 ROLLBACK — NON-DESTRUCTIVE. Restores the exact M1 bodies of live_grant / nexa_assist_issue / nexa_assist_attest and removes API access to the new listing function.
-- KEEPS: nexa_assist.pilot_enrollment (rows), nexa_capture.list_mine, public.nexa_capture_list (no API execute), every record/attestation/grant/event. Nothing is dropped or deleted.
-- Effect: the server stops requiring enrollment (baseline M1/M2 behaviour: any ACTIVE clinical physician can obtain an 'assistance' grant when a client asks for it).
-- Client flags (assistAuthority/remotePreservation) should be turned OFF first/at the same time; un-enrolling (revoked_at) is the lighter alternative that does not need this file.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='30s';
CREATE OR REPLACE FUNCTION nexa_assist.live_grant(p_owner uuid, p_enc uuid, p_purpose text) RETURNS nexa_assist.grants LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
  SELECT g FROM nexa_assist.grants g WHERE g.owner_id=p_owner AND g.encounter_id=p_enc AND g.purpose=p_purpose AND g.revoked_at IS NULL
    AND g.expires_at > statement_timestamp() AND nexa_assist.active(p_owner) ORDER BY g.issued_at DESC LIMIT 1
$$;
CREATE OR REPLACE FUNCTION public.nexa_assist_issue(p_encounter uuid, p_purpose text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE me uuid := nexa_assist.me(); g nexa_assist.grants; aid uuid;
BEGIN
  IF p_encounter IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
  IF p_purpose IS NULL OR p_purpose NOT IN ('assistance','clinical_backup') THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'PURPOSE_NOT_ISSUABLE'); END IF;
  IF NOT nexa_assist.active(me) THEN RETURN nexa_assist.deny(me,p_encounter,'issue',p_purpose,'CLINICAL_ACCESS_REQUIRED'); END IF;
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
  INSERT INTO nexa_assist.attestations(owner_id,encounter_id,statement_digest) VALUES (me,p_encounter,p_statement_digest) ON CONFLICT DO NOTHING;
  SELECT attestation_id INTO aid FROM nexa_assist.attestations WHERE owner_id=me AND encounter_id=p_encounter AND statement_digest=p_statement_digest;
  INSERT INTO nexa_assist.events(actor,encounter_id,kind,outcome) VALUES (me,p_encounter,'attest','recorded');
  RETURN jsonb_build_object('attestation_id',aid,'evidence_only',true,'external_ai_authorized',false);
END $$;
REVOKE ALL ON FUNCTION public.nexa_capture_list(integer) FROM PUBLIC, anon, authenticated, service_role;
DO $v$ BEGIN
  IF has_function_privilege('anon','public.nexa_capture_list(integer)','EXECUTE') OR has_function_privilege('authenticated','public.nexa_capture_list(integer)','EXECUTE') THEN RAISE EXCEPTION 'S914_ROLLBACK_ACL_FAILED'; END IF;
  IF pg_get_functiondef('public.nexa_assist_issue(uuid,text)'::regprocedure) ~ 'pilot_ok' OR pg_get_functiondef('nexa_assist.live_grant(uuid,uuid,text)'::regprocedure) ~ 'pilot_ok' OR pg_get_functiondef('public.nexa_assist_attest(uuid,text)'::regprocedure) ~ 'pilot_ok' THEN RAISE EXCEPTION 'S914_ROLLBACK_BODY_NOT_RESTORED'; END IF;
END $v$;
COMMIT;
