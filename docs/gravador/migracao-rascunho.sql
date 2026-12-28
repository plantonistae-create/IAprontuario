-- NÃO APLICADO. Este rascunho precisa do OK explícito do proprietário antes de qualquer migração.
-- Sessões efêmeras; a autoridade de escrita será uma RPC/serviço transacional futuro.

begin;

create table public.nexa_gravador_sessoes (
  id text primary key check (id ~ '^[0-9a-f]{32}$'),
  dono uuid not null references auth.users(id),
  atendimento_token uuid not null, -- token opaco, sem identificador clínico do paciente
  gravador_token uuid,
  estado text not null default 'aguardando' check (estado in
    ('aguardando', 'pareado', 'gravando', 'pausado', 'encerrado', 'expirado', 'revogado')),
  codigo_hash bytea check (octet_length(codigo_hash) = 32),
  criado_em timestamptz not null default now(),
  codigo_expira_em timestamptz not null default (now() + interval '5 minutes'),
  expira_em timestamptz not null default (now() + interval '12 hours'),
  ultimo_batimento_em timestamptz,
  consentimento_ref uuid, -- referência opaca ao registro de consentimento/audit
  consentimento_em timestamptz,
  check (codigo_expira_em > criado_em and codigo_expira_em <= criado_em + interval '5 minutes'),
  check (expira_em >= codigo_expira_em),
  check ((estado = 'aguardando') = (codigo_hash is not null)),
  check (estado not in ('pareado', 'gravando', 'pausado') or gravador_token is not null),
  check ((consentimento_ref is null) = (consentimento_em is null)),
  check (estado not in ('gravando', 'pausado') or consentimento_ref is not null)
);

-- O índice arbitra inclusive criações concorrentes. A expiração deve ser marcada
-- na mesma transação antes de criar outra sessão do dono (e em limpeza periódica):
-- update public.nexa_gravador_sessoes set estado = 'expirado', codigo_hash = null
-- where dono = <dono autenticado> and estado in ('aguardando','pareado','gravando','pausado')
--   and (expira_em <= now() or (estado = 'aguardando' and codigo_expira_em <= now()));
create unique index nexa_gravador_um_ativo_por_dono
  on public.nexa_gravador_sessoes (dono)
  where estado in ('aguardando', 'pareado', 'gravando', 'pausado');

alter table public.nexa_gravador_sessoes enable row level security;
revoke all on public.nexa_gravador_sessoes from public, anon, authenticated;
grant select (id, dono, atendimento_token, gravador_token, estado, criado_em,
  codigo_expira_em, expira_em, ultimo_batimento_em, consentimento_ref, consentimento_em)
  on public.nexa_gravador_sessoes to authenticated;

create policy nexa_gravador_leitura_dono on public.nexa_gravador_sessoes
  for select to authenticated using (dono = (select auth.uid()));

-- A RPC futura deve consumir o hash atomicamente, validar o dono e o dispositivo,
-- registrar consentimento, aplicar transições e atualizar o batimento. Clientes
-- autenticados não têm permissão direta de escrita nem de leitura do hash.

-- Tópico privado: gravador:<id>. O cliente deverá usar private: true.
-- Somente broadcast; conteúdo das frases cifrado no dispositivo.
-- Políticas restritivas também protegem este prefixo de permissões preexistentes.
create policy nexa_gravador_canal_limite_leitura on realtime.messages
  as restrictive for select to authenticated using (
    coalesce(realtime.topic(), '') not like 'gravador:%' or (
      extension = 'broadcast' and exists (
        select 1 from public.nexa_gravador_sessoes s
        where s.dono = (select auth.uid()) and realtime.topic() = 'gravador:' || s.id
          and s.estado in ('pareado', 'gravando', 'pausado') and s.expira_em > now()
      )
    )
  );

create policy nexa_gravador_canal_limite_envio on realtime.messages
  as restrictive for insert to authenticated with check (
    coalesce(realtime.topic(), '') not like 'gravador:%' or (
      extension = 'broadcast' and exists (
        select 1 from public.nexa_gravador_sessoes s
        where s.dono = (select auth.uid()) and realtime.topic() = 'gravador:' || s.id
          and s.estado in ('pareado', 'gravando', 'pausado') and s.expira_em > now()
      )
    )
  );

create policy nexa_gravador_canal_anon_leitura on realtime.messages
  as restrictive for select to anon using (coalesce(realtime.topic(), '') not like 'gravador:%');

create policy nexa_gravador_canal_anon_envio on realtime.messages
  as restrictive for insert to anon with check (coalesce(realtime.topic(), '') not like 'gravador:%');

create policy nexa_gravador_canal_leitura on realtime.messages
  for select to authenticated using (
    extension = 'broadcast' and exists (
      select 1 from public.nexa_gravador_sessoes s
      where s.dono = (select auth.uid()) and realtime.topic() = 'gravador:' || s.id
        and s.estado in ('pareado', 'gravando', 'pausado') and s.expira_em > now()
    )
  );

create policy nexa_gravador_canal_envio on realtime.messages
  for insert to authenticated with check (
    extension = 'broadcast' and exists (
      select 1 from public.nexa_gravador_sessoes s
      where s.dono = (select auth.uid()) and realtime.topic() = 'gravador:' || s.id
        and s.estado in ('pareado', 'gravando', 'pausado') and s.expira_em > now()
    )
  );

commit;
