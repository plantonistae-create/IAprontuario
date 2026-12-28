-- Transcrição completa da consulta, guardada ao lado do prontuário para o desenvolvimento do NEXA Core.
-- Autorizada pelo proprietário em 28/12/2026. Só cria objetos novos; nenhuma tabela existente é alterada.
-- Só grava para contas listadas em nexa_transcricao_contas (vazia aqui; a conta é incluída à parte, na aplicação).
-- Prazo: 180 dias. Apagar a consulta apaga a transcrição. Treino continua desautorizado por definição da coluna.
-- Desligar: supabase/ops/TRANSCRICAO/desligar.sql (não apaga nada).
begin;
create table public.nexa_transcricao_contas (
  owner         uuid primary key references auth.users(id) on delete cascade,
  autorizada_em timestamptz not null default now()
);
create table public.nexa_transcricoes (
  owner             uuid not null references auth.users(id) on delete cascade,
  consulta          text not null references public.consultation_history(id) on delete cascade,
  versao            text not null check (versao ~ '^[0-9a-f]{64}$'),
  texto             text not null check (length(texto) between 1 and 150000),
  origem            text not null check (origem in ('server_transcription','physician_confirmed_segments')),
  treino_autorizado boolean not null default false check (treino_autorizado = false),
  criada_em         timestamptz not null default now(),
  expira_em         timestamptz not null default now() + interval '180 days',
  primary key (consulta, versao)
);
create index nexa_transcricoes_dono on public.nexa_transcricoes (owner, criada_em);
create index nexa_transcricoes_prazo on public.nexa_transcricoes (expira_em);
alter table public.nexa_transcricao_contas enable row level security;
alter table public.nexa_transcricoes enable row level security;
revoke all on public.nexa_transcricao_contas, public.nexa_transcricoes from public, anon, authenticated;
grant select on public.nexa_transcricoes to authenticated;
create policy nexa_transcricoes_ler_propria on public.nexa_transcricoes for select to authenticated
  using (owner = (select auth.uid()) and expira_em > now());

create function public.nexa_transcricao_ativa(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_owner is not null and p_owner = auth.uid()
    and exists (select 1 from public.nexa_transcricao_contas c where c.owner = p_owner)
    and exists (select 1 from public.get_my_capabilities() c where c.access_status = 'active' and c.clinical_access);
$$;

-- Texto diferente da mesma consulta vira outra versão; nada é sobrescrito.
create function public.nexa_transcricao_guardar(p_owner uuid, p_consulta text, p_texto text, p_origem text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.nexa_transcricao_ativa(p_owner) then raise exception 'ACCESS_DENIED' using errcode = '42501'; end if;
  if p_texto is null or length(p_texto) not between 1 and 150000 then raise exception 'BAD_TEXT' using errcode = '22023'; end if;
  delete from public.nexa_transcricoes where expira_em <= now();
  if not exists (select 1 from public.consultation_history h where h.id = p_consulta and h.user_id = p_owner) then
    return jsonb_build_object('ok', false, 'motivo', 'CONSULTA_AINDA_NAO_SALVA'); end if;
  insert into public.nexa_transcricoes(owner, consulta, versao, texto, origem)
    values (p_owner, p_consulta, encode(sha256(convert_to(p_texto, 'UTF8')), 'hex'), p_texto, p_origem)
    on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.nexa_transcricao_ativa(uuid), public.nexa_transcricao_guardar(uuid, text, text, text) from public, anon;
grant execute on function public.nexa_transcricao_ativa(uuid), public.nexa_transcricao_guardar(uuid, text, text, text) to authenticated;
commit;
