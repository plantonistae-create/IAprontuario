-- LOCAL, SYNTHETIC shims so the repo migrations can be applied offline in a throwaway Postgres 16.
-- The base tables audit_cases / consultation_history are NOT created by any migration in this repo
-- (they pre-exist in the hosted DB), so their base shape below is an ASSUMPTION reconstructed from the columns
-- the migrations and the handler use. RLS ENABLE on consultation_history is also assumed (not in repo).
create extension if not exists pgcrypto;
do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function public.has_active_clinical_access() returns boolean language sql stable as $$ select true $$;
grant usage on schema public, auth to authenticated, anon, service_role;

create table public.consultation_history (
  id text primary key default gen_random_uuid()::text,
  user_id uuid not null,
  fields jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.consultation_history enable row level security;

create table public.audit_cases (
  id uuid primary key default gen_random_uuid(),
  source_consultation_id uuid not null,
  submitted_by uuid not null,
  deidentified_fields jsonb,
  status text not null default 'pending',
  submitted_at timestamptz not null default now(),
  constraint audit_cases_source_consultation_id_key unique (source_consultation_id)
);
alter table public.audit_cases enable row level security; -- assumed; no policy for authenticated exists in the repo
grant all on public.audit_cases, public.consultation_history to service_role;
