-- RS11 — Radar Studio: estado versionado por médico (PROPOSTA, NÃO APLICADA).
-- Não executar em ambiente hospedado sem autorização específica do proprietário. Testada apenas em PostgreSQL descartável
-- (tests/lab/radar-studio-pg-lab.mjs). Não contém dados de paciente: só configuração clínica do próprio médico.
begin;

create table public.radar_studio_state (
  owner        uuid primary key references auth.users(id) on delete cascade,
  rev          bigint not null default 0 check (rev >= 0),
  state        jsonb not null,
  state_digest text   not null check (state_digest ~ '^[0-9a-f]{64}$'),
  updated_at   timestamptz not null default now(),
  updated_by   uuid not null,
  constraint radar_studio_state_object check (jsonb_typeof(state) = 'object'),
  constraint radar_studio_state_size   check (pg_column_size(state) < 4000000)
);

create table public.radar_studio_state_history (
  id           bigint generated always as identity primary key,
  owner        uuid not null,
  rev          bigint not null,
  state        jsonb not null,
  state_digest text not null,
  saved_at     timestamptz not null default now(),
  unique (owner, rev)
);

-- chaves que indicam dado de paciente/identificação: recusadas em qualquer nível do JSON
create function public.radar_studio_has_forbidden_keys(j jsonb) returns boolean
language plpgsql immutable parallel safe set search_path = pg_catalog as $$
declare k text; v jsonb;
begin
  if jsonb_typeof(j) = 'object' then
    for k, v in select * from jsonb_each(j) loop
      if k ~* '(^|_)(patient|paciente|transcri[a-z]*|audio|cpf|rg|nome|full_?name|email|phone|telefone|prontuario|hda|mrn|dob|birth|nascimento|endereco|address)(_|$)' then return true; end if;
      if public.radar_studio_has_forbidden_keys(v) then return true; end if;
    end loop;
  elsif jsonb_typeof(j) = 'array' then
    for v in select * from jsonb_array_elements(j) loop
      if public.radar_studio_has_forbidden_keys(v) then return true; end if;
    end loop;
  end if;
  return false;
end $$;

alter table public.radar_studio_state         enable row level security;
alter table public.radar_studio_state         force  row level security;
alter table public.radar_studio_state_history enable row level security;
alter table public.radar_studio_state_history force  row level security;

-- leitura somente do próprio médico; NENHUMA escrita direta (tudo passa pela função com compare-and-swap)
create policy radar_studio_state_read on public.radar_studio_state
  for select to authenticated using (owner = auth.uid());
create policy radar_studio_history_read on public.radar_studio_state_history
  for select to authenticated using (owner = auth.uid());

revoke all on public.radar_studio_state, public.radar_studio_state_history from public, anon, authenticated;
grant select on public.radar_studio_state, public.radar_studio_state_history to authenticated;

-- histórico imutável
create function public.radar_studio_history_immutable() returns trigger language plpgsql as $$
begin raise exception 'RADAR_STUDIO_HISTORY_IMMUTABLE'; end $$;
create trigger radar_studio_history_no_update before update or delete on public.radar_studio_state_history
  for each row execute function public.radar_studio_history_immutable();

create function public.radar_studio_pull()
returns table (rev bigint, state jsonb, state_digest text)
language sql security invoker set search_path = public, pg_temp as $$
  select s.rev, s.state, s.state_digest from public.radar_studio_state s where s.owner = auth.uid();
$$;

create function public.radar_studio_push(p_expected_rev bigint, p_state jsonb, p_digest text)
returns table (ok boolean, rev bigint)
language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); cur bigint; adm boolean;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select coalesce(p.is_admin, false) into adm from public.profiles p where p.id = uid;
  if adm is not true then raise exception 'ADMIN_REQUIRED' using errcode = '42501'; end if;
  if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'BAD_STATE'; end if;
  if p_state ->> 'owner' is distinct from uid::text then raise exception 'OWNER_MISMATCH' using errcode = '42501'; end if;
  if public.radar_studio_has_forbidden_keys(p_state) then raise exception 'PATIENT_DATA_KEYS'; end if;
  if p_digest !~ '^[0-9a-f]{64}$' then raise exception 'BAD_DIGEST'; end if;
  select s.rev into cur from public.radar_studio_state s where s.owner = uid for update;
  if cur is null then
    if coalesce(p_expected_rev, 0) <> 0 then return query select false, 0::bigint; return; end if;
    insert into public.radar_studio_state(owner, rev, state, state_digest, updated_by) values (uid, 1, p_state, p_digest, uid);
    insert into public.radar_studio_state_history(owner, rev, state, state_digest) values (uid, 1, p_state, p_digest);
    return query select true, 1::bigint; return;
  end if;
  if p_expected_rev is distinct from cur then return query select false, cur; return; end if;
  update public.radar_studio_state s set rev = cur + 1, state = p_state, state_digest = p_digest, updated_at = now(), updated_by = uid where s.owner = uid;
  insert into public.radar_studio_state_history(owner, rev, state, state_digest) values (uid, cur + 1, p_state, p_digest);
  return query select true, cur + 1;
end $$;

revoke all on function public.radar_studio_push(bigint, jsonb, text), public.radar_studio_pull() from public, anon;
grant execute on function public.radar_studio_push(bigint, jsonb, text), public.radar_studio_pull() to authenticated;

commit;
