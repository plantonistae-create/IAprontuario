-- Reforço das funções de preferências (revisão de segurança, 26/12/2026). Nenhum dado é alterado.
-- p_owner: a aba diz de quem são as preferências; se a sessão do navegador já for de outro médico, recusa em vez de misturar contas.
-- Conta: só ativa e com acesso clínico, a mesma regra do aplicativo.
begin;
drop function public.nexa_prefs_load();
drop function public.nexa_prefs_save(bigint, jsonb);

create function public.nexa_prefs_load(p_owner uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_owner is distinct from uid then raise exception 'OWNER_MISMATCH' using errcode = '42501'; end if;
  if not exists (select 1 from public.get_my_capabilities() c where c.access_status = 'active' and c.clinical_access) then
    raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  return (select jsonb_build_object('rev', p.rev, 'prefs', p.prefs) from public.nexa_user_prefs p where p.owner = uid);
end $$;

create function public.nexa_prefs_save(p_owner uuid, p_rev bigint, p_prefs jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); novo bigint;
begin
  if uid is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  if p_owner is distinct from uid then raise exception 'OWNER_MISMATCH' using errcode = '42501'; end if;
  if not exists (select 1 from public.get_my_capabilities() c where c.access_status = 'active' and c.clinical_access) then
    raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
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

revoke all on function public.nexa_prefs_load(uuid), public.nexa_prefs_save(uuid, bigint, jsonb) from public, anon;
grant execute on function public.nexa_prefs_load(uuid), public.nexa_prefs_save(uuid, bigint, jsonb) to authenticated;
commit;
