-- Invariants checked against the REAL migrations (+ shims). Each \echo line prints PASS/FAIL via DO blocks that raise on failure.
\set ON_ERROR_STOP on
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''
\set E '''1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'''

-- seed as owner (superuser): A's encounter
insert into public.consultation_history(id,user_id,fields,encounter_id,encounter_state,sync_version)
values ('00000000-0000-4000-8000-0000000000aa', :A, '{"hda":"Paciente sintetico, dor lombar ha 3 dias."}', :E, 'ready_for_audit', 7);

-- 1. encounter_id is globally unique (admin lookup by encounter_id is unambiguous)
do $$ begin
  begin
    insert into public.consultation_history(id,user_id,encounter_id) values ('00000000-0000-4000-8000-0000000000bb','bbbbbbbb-0000-4000-8000-000000000002','1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d');
    raise exception 'FAIL: duplicate encounter_id accepted';
  exception when unique_violation then raise notice 'PASS 1: encounter_id globally unique'; end;
end $$;

-- 2. RLS: B cannot SELECT A's encounter; A can
set role authenticated;
select set_config('request.jwt.claim.sub', :B, false);
do $$ declare n int; begin select count(*) into n from public.consultation_history where encounter_id='1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  if n<>0 then raise exception 'FAIL: B sees A encounter (%)', n; end if; raise notice 'PASS 2a: B cannot see A encounter via RLS'; end $$;
select set_config('request.jwt.claim.sub', :A, false);
do $$ declare n int; begin select count(*) into n from public.consultation_history where encounter_id='1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  if n<>1 then raise exception 'FAIL: A cannot see own encounter'; end if; raise notice 'PASS 2b: A sees own encounter'; end $$;

-- 3. RLS: B cannot insert a row claiming A's user_id, cannot update A's row
select set_config('request.jwt.claim.sub', :B, false);
do $$ declare n int; begin
  begin insert into public.consultation_history(id,user_id,encounter_state) values ('00000000-0000-4000-8000-0000000000cc','aaaaaaaa-0000-4000-8000-000000000001','draft');
    raise exception 'FAIL: B inserted row for A'; exception when insufficient_privilege then raise notice 'PASS 3a: B insert as A denied'; end;
  update public.consultation_history set fields='{"x":1}' where encounter_id='1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
  get diagnostics n = row_count; if n<>0 then raise exception 'FAIL: B updated A row'; end if; raise notice 'PASS 3b: B update of A row affects 0 rows'; end $$;

-- 4. audit_cases (RLS enabled assumed, no authenticated policy): authenticated reads/writes nothing
do $$ declare n int; begin
  begin select count(*) into n from public.audit_cases; if n<>0 then raise exception 'FAIL: rows visible'; end if; raise notice 'PASS 4a: authenticated sees 0 audit_cases rows (RLS on, no policy; or no grant)';
  exception when insufficient_privilege then raise notice 'PASS 4a: authenticated has no privilege on audit_cases'; end;
  begin insert into public.audit_cases(source_consultation_id,submitted_by) values ('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d','bbbbbbbb-0000-4000-8000-000000000002'); raise exception 'FAIL: authenticated insert allowed';
  exception when insufficient_privilege then raise notice 'PASS 4b: authenticated insert into audit_cases denied'; end;
end $$;
reset role;

-- 5. UNIQUE(source_consultation_id, snapshot_version) from the REAL migration 20260925200350, and the legacy single-column key is gone
insert into public.audit_cases(source_consultation_id,submitted_by,snapshot_version) values (:E, :A, 'final-v1');
do $$ begin
  begin insert into public.audit_cases(source_consultation_id,submitted_by,snapshot_version) values ('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d','bbbbbbbb-0000-4000-8000-000000000002','final-v1');
    raise exception 'FAIL: duplicate (source,snapshot) accepted'; exception when unique_violation then raise notice 'PASS 5a: duplicate (source_consultation_id,snapshot_version) -> 23505'; end;
  insert into public.audit_cases(source_consultation_id,submitted_by,snapshot_version) values ('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d','aaaaaaaa-0000-4000-8000-000000000001','final-v2');
  raise notice 'PASS 5b: different snapshot_version accepted';
  if exists (select 1 from pg_constraint where conname='audit_cases_source_consultation_id_key') then raise exception 'FAIL: legacy key remains'; end if;
  raise notice 'PASS 5c: legacy single-column unique key dropped';
end $$;

-- 6. atomic reservation semantics: INSERT ... ON CONFLICT DO NOTHING on the unique key returns 0 rows the second time
do $$ declare n int; begin
  insert into public.audit_cases(source_consultation_id,submitted_by,snapshot_version) values ('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d','aaaaaaaa-0000-4000-8000-000000000001','final-v3') on conflict (source_consultation_id,snapshot_version) do nothing;
  insert into public.audit_cases(source_consultation_id,submitted_by,snapshot_version) values ('1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d','aaaaaaaa-0000-4000-8000-000000000001','final-v3') on conflict (source_consultation_id,snapshot_version) do nothing;
  get diagnostics n = row_count; if n<>0 then raise exception 'FAIL: ON CONFLICT inserted twice'; end if; raise notice 'PASS 6: ON CONFLICT DO NOTHING reservation is atomic on the unique key'; end $$;
