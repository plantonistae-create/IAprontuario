-- Reforço da guarda da transcrição (revisão de segurança, 28/12/2026).
-- Leitura exige a mesma permissão ativa do prontuário. A limpeza do prazo roda todo dia, sem depender de uso nem de autorização.
begin;
create extension if not exists pg_cron;
drop policy nexa_transcricoes_ler_propria on public.nexa_transcricoes;
create policy nexa_transcricoes_ler_propria on public.nexa_transcricoes for select to authenticated
  using (owner = (select auth.uid()) and (select public.has_active_clinical_access()) and expira_em > now());
select cron.schedule('nexa-transcricoes-prazo', '17 6 * * *', $$delete from public.nexa_transcricoes where expira_em <= now()$$);
commit;
