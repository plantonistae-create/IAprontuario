// S9.14 — SERVER-SIDE pilot scope + owner listing, proven on a disposable PostgreSQL 16 with the REAL M1/M2 migrations and the PROPOSAL applied on top. Nothing hosted; synthetic ids only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startLab } from './lab/s913-pg-lab.mjs';
const D2 = 'eeeeeeee-0000-4000-8000-0000000000e1', A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b1', C = 'cccccccc-0000-4000-8000-0000000000c1', D = 'dddddddd-0000-4000-8000-0000000000d1';
const E = (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`;
const dig = (c) => c.repeat(64);
test('server pilot scope', async (t) => {
  const L = startLab();
  try {
    L.addUser(A, 'A', true); L.addUser(B, 'B', true); L.addUser(C, 'C', true); L.addUser(D, 'D', false); L.addUser(D2, 'D2', true);
    const lab = (sub, name, args) => L.rpc(sub, name, args);
    const enrollAndAppend = (sub, enc, kind = 'radar', seq = 1) => { lab(sub, 'nexa_assist_attest', { p_encounter: enc, p_statement_digest: dig('a') }); const g = lab(sub, 'nexa_assist_issue', { p_encounter: enc, p_purpose: 'assistance' }); return { g, a: g.authorized ? lab(sub, 'nexa_capture_append', { p_encounter: enc, p_kind: kind, p_payload: { synthetic: true }, p_expected_seq: seq }) : null }; };

    await t.test('BASELINE (M1+M2 only): any active clinical physician can obtain a grant — the gap the proposal closes', () => {
      const r = enrollAndAppend(C, E('c'));
      assert.equal(r.g.authorized, true); assert.equal(r.a.appended, true);
    });
    const defHash = () => L.psql(`select string_agg(left(encode(sha256(convert_to(regexp_replace(pg_get_functiondef(p.oid),'\\s+',' ','g'),'UTF8')),'hex'),16), ',' order by p.oid::regprocedure::text) from pg_proc p where p.oid in ('nexa_assist.live_grant(uuid,uuid,text)'::regprocedure,'public.nexa_assist_issue(uuid,text)'::regprocedure,'public.nexa_assist_attest(uuid,text)'::regprocedure);`);
    const baselineDefs = defHash();
    L.applyProposal('supabase/proposals/S914/pilot_scope_and_list.PROPOSAL.sql');
    L.psql(`insert into nexa_assist.pilot_enrollment(owner_id,note) values ('${A}','lab'),('${B}','lab');`);

    await t.test('after the proposal: a non-enrolled ACTIVE physician cannot get a grant, cannot append, and a grant issued BEFORE is no longer live', () => {
      const enc = E('e'); lab(C, 'nexa_assist_attest', { p_encounter: enc, p_statement_digest: dig('b') });
      const g = lab(C, 'nexa_assist_issue', { p_encounter: enc, p_purpose: 'assistance' }); assert.equal(g.authorized, false); assert.equal(g.reason, 'PILOT_NOT_ENROLLED');
      assert.equal(lab(C, 'nexa_capture_append', { p_encounter: enc, p_kind: 'radar', p_payload: { synthetic: true }, p_expected_seq: 1 }).reason, 'ASSISTANCE_GRANT_REQUIRED');
      const old = E('c'); assert.equal(lab(C, 'nexa_assist_verify', { p_encounter: old, p_purpose: 'assistance' }).authorized, false, 'grant issued before the proposal is not live for a non-enrolled user');
      assert.equal(lab(C, 'nexa_capture_append', { p_encounter: old, p_kind: 'radar', p_payload: { synthetic: true }, p_expected_seq: 2 }).appended, false);
      assert.equal(lab(C, 'nexa_capture_read_chain', { p_encounter: old }).length, 1, 'records already written stay readable by their owner');
    });
    await t.test('callers outside the pilot cannot write ANY immutable row through the authority functions (no spam, no grant)', () => {
      const cnt = () => L.psql(`select (select count(*) from nexa_assist.attestations)||'/'||(select count(*) from nexa_assist.events)||'/'||(select count(*) from nexa_assist.grants)`);
      const before = cnt(); const enc = E('5');
      const at = lab(C, 'nexa_assist_attest', { p_encounter: enc, p_statement_digest: dig('d') }); assert.equal(at.recorded, false); assert.equal(at.reason, 'PILOT_NOT_ENROLLED');
      const is = lab(C, 'nexa_assist_issue', { p_encounter: enc, p_purpose: 'assistance' }); assert.equal(is.authorized, false); assert.equal(is.reason, 'PILOT_NOT_ENROLLED');
      const cb = lab(C, 'nexa_assist_issue', { p_encounter: enc, p_purpose: 'clinical_backup' }); assert.equal(cb.authorized, false, 'clinical_backup purpose is also refused');
      assert.equal(cnt(), before, 'attestations/events/grants unchanged');
      assert.equal(lab(C, 'nexa_assist_verify', { p_encounter: enc, p_purpose: 'assistance' }).authorized, false);
    });
    await t.test('two ENROLLED active physicians: own chains, listing, cross-isolation', () => {
      const ea = E('1'), eb = E('2'); assert.equal(enrollAndAppend(A, ea).a.appended, true); assert.equal(enrollAndAppend(B, eb).a.appended, true);
      lab(A, 'nexa_capture_append', { p_encounter: ea, p_kind: 'transcript_final', p_payload: { text: 'x' }, p_expected_seq: 2 });
      const la = lab(A, 'nexa_capture_list', { p_limit: 50 }), lb = lab(B, 'nexa_capture_list', { p_limit: 50 });
      assert.deepEqual(la.map((x) => x.encounter_id), [ea]); assert.equal(la[0].records, 2); assert.match(la[0].head_digest, /^[0-9a-f]{64}$/);
      assert.deepEqual(lb.map((x) => x.encounter_id), [eb]);
      assert.deepEqual(lab(B, 'nexa_capture_read_chain', { p_encounter: ea }), []); assert.equal(lab(B, 'nexa_capture_append', { p_encounter: ea, p_kind: 'radar', p_payload: { synthetic: true }, p_expected_seq: 3 }).reason, 'ASSISTANCE_GRANT_REQUIRED');
      assert.deepEqual(lab(C, 'nexa_capture_list', { p_limit: 5 }).map((x) => x.encounter_id), [E('c')], 'C lists only its own pre-proposal record');
      assert.deepEqual(lab(D, 'nexa_capture_list', { p_limit: 5 }), [], 'inactive user lists nothing');
    });
    await t.test('un-enrolling stops appends immediately; reads, verify and listing keep working; re-enrolling resumes (idempotent seq)', () => {
      const ea = E('1'); L.psql(`update nexa_assist.pilot_enrollment set revoked_at=now() where owner_id='${A}';`);
      assert.equal(lab(A, 'nexa_capture_append', { p_encounter: ea, p_kind: 'radar', p_payload: { synthetic: true }, p_expected_seq: 3 }).reason, 'ASSISTANCE_GRANT_REQUIRED');
      assert.equal(lab(A, 'nexa_capture_read_chain', { p_encounter: ea }).length, 2); assert.equal(lab(A, 'nexa_capture_verify_chain', { p_encounter: ea }).valid, true); assert.equal(lab(A, 'nexa_capture_list', { p_limit: 5 }).length, 1);
      lab(A, 'nexa_assist_attest', { p_encounter: E('3'), p_statement_digest: dig('c') }); assert.equal(lab(A, 'nexa_assist_issue', { p_encounter: E('3'), p_purpose: 'assistance' }).reason, 'PILOT_NOT_ENROLLED');
      L.psql(`update nexa_assist.pilot_enrollment set revoked_at=null where owner_id='${A}';`);
      assert.equal(lab(A, 'nexa_capture_append', { p_encounter: ea, p_kind: 'radar', p_payload: { synthetic: true }, p_expected_seq: 3 }).appended, true);
    });
    await t.test('ACL: the enrollment table is invisible to API roles; list is authenticated-only; records stay immutable', () => {
      for (const role of ['authenticated', 'anon', 'service_role']) assert.throws(() => L.psql('select count(*) from nexa_assist.pilot_enrollment;', { sub: A, role }), /permission denied/, role);
      assert.throws(() => L.psql(`select public.nexa_capture_list(5);`, { role: 'anon' }), /permission denied/); assert.throws(() => L.psql(`select public.nexa_capture_list(5);`, { role: 'service_role' }), /permission denied/);
      assert.throws(() => L.psql(`update nexa_capture.records set payload='{}'::jsonb;`), /./);
      assert.equal(lab(A, 'nexa_capture_list', { p_limit: 100000 }).length, 1, 'limit is clamped; owner argument does not exist');
    });
    await t.test('ROLLBACK (non destructive): original M1 bodies restored byte-for-byte, data kept, baseline behaviour returns, list no longer callable', () => {
      const keep = L.psql(`select (select count(*) from nexa_capture.records)||'/'||(select count(*) from nexa_assist.pilot_enrollment)||'/'||(select count(*) from nexa_assist.grants)`);
      L.applyProposal('supabase/proposals/S914/rollback.S914.NON-DESTRUCTIVE.sql');
      assert.equal(defHash(), baselineDefs, 'live_grant / issue / attest are exactly the M1 bodies again');
      assert.equal(L.psql(`select (select count(*) from nexa_capture.records)||'/'||(select count(*) from nexa_assist.pilot_enrollment)||'/'||(select count(*) from nexa_assist.grants)`), keep, 'no row deleted or changed');
      assert.throws(() => L.psql(`select public.nexa_capture_list(5);`, { sub: A, role: 'authenticated' }), /permission denied/);
      const r = enrollAndAppend(D2, E('9')); assert.equal(r.g.authorized, true, 'baseline: any active clinical physician can obtain a grant again');
    });
  } finally { L.stop(); }
});
