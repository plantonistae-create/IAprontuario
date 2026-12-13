-- REVIEW ONLY — NOT APPLIED. No hosted migration is authorised in this lot.
-- Purpose: server-side authorisation seam for per-physician capabilities (future NEXA Plus). Today every authorised physician is allowed (default allow).
-- The frontend flag `currentProf.capabilities.radar === false` is advisory; the server (edge functions realtime-call / realtime-radar) must call nexa_has_capability() before any Radar-exclusive call.
-- No billing, no paywall, no plan prices here.
create table if not exists public.nexa_capabilities (
  user_id    uuid not null references auth.users(id) on delete cascade,
  capability text not null check (capability ~ '^[a-z_]{2,40}$'),
  allowed    boolean not null default true,
  source     text not null default 'default',   -- 'default' | 'plan' | 'admin'
  updated_at timestamptz not null default now(),
  primary key (user_id, capability)
);
alter table public.nexa_capabilities enable row level security;
-- physicians may read their own capabilities; only service role writes
create policy nexa_capabilities_read_own on public.nexa_capabilities for select using (user_id = auth.uid());

-- Default allow: absence of a row means allowed.
create or replace function public.nexa_has_capability(p_user uuid, p_capability text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select allowed from public.nexa_capabilities where user_id = p_user and capability = p_capability), true)
$$;
revoke all on function public.nexa_has_capability(uuid, text) from public;
grant execute on function public.nexa_has_capability(uuid, text) to authenticated, service_role;
-- Enforcement point (edge functions): if not nexa_has_capability(auth.uid(), 'radar') => HTTP 403 before any paid call.
