-- Preferências do médico na conta (locais de trabalho, padrões, modelos pessoais), para valerem em qualquer computador.
-- Autorizada pelo proprietário em 26/12/2026. Só cria objetos novos; não toca em nenhuma tabela existente. Não é lugar de dado de paciente.
-- Acesso: ninguém lê ou escreve a tabela direto. As duas funções só alcançam a linha de quem está logado (auth.uid()).
-- Desfazer: supabase/ops/PREFS/rollback.NON-DESTRUCTIVE.sql (tira o acesso, não apaga dados).
begin;

create table public.nexa_user_prefs (
  owner         uuid primary key references auth.users(id) on delete cascade,
  rev           bigint not null default 1 check (rev > 0),
  prefs         jsonb  not null check (jsonb_typeof(prefs) = 'object' and octet_length(prefs::text) <= 524288),
  previous      jsonb,
  updated_at    timestamptz not null default now()
);
alter table public.nexa_user_prefs enable row level security;
revoke all on public.nexa_user_prefs from public, anon, authenticated;

create function public.nexa_prefs_load() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('rev', p.rev, 'prefs', p.prefs) from public.nexa_user_prefs p where p.owner = auth.uid();
$$;

-- Só grava se p_rev for a revisão atual (0 = ainda não existe). Senão devolve ok=false e o navegador junta as mudanças.
create function public.nexa_prefs_save(p_rev bigint, p_prefs jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); novo bigint;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_prefs is null or jsonb_typeof(p_prefs) <> 'object' or jsonb_typeof(p_prefs->'sites') is distinct from 'array'
     or jsonb_typeof(p_prefs->'templates') is distinct from 'array' then raise exception 'BAD_PREFS' using errcode = '22023'; end if;
  if octet_length(p_prefs::text) > 524288 then raise exception 'PREFS_TOO_LARGE' using errcode = '22023'; end if;
  if coalesce(p_rev, 0) = 0 then
    insert into public.nexa_user_prefs(owner, prefs) values (uid, p_prefs) on conflict (owner) do nothing returning rev into novo;
  else
    update public.nexa_user_prefs t set previous = t.prefs, prefs = p_prefs, rev = t.rev + 1, updated_at = now()
      where t.owner = uid and t.rev = p_rev returning t.rev into novo;
  end if;
  return jsonb_build_object('ok', novo is not null, 'rev', novo);
end $$;

revoke all on function public.nexa_prefs_load(), public.nexa_prefs_save(bigint, jsonb) from public, anon;
grant execute on function public.nexa_prefs_load(), public.nexa_prefs_save(bigint, jsonb) to authenticated;

commit;
