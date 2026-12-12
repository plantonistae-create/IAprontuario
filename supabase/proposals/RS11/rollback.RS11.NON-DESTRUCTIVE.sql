-- Reversão da proposta RS11. Preserva os dados: renomeia as tabelas em vez de apagá-las (nenhuma exclusão de dados).
begin;
revoke execute on function public.radar_studio_push(bigint, jsonb, text), public.radar_studio_pull() from authenticated;
alter function public.radar_studio_push(bigint, jsonb, text) rename to radar_studio_push_disabled;
alter function public.radar_studio_pull() rename to radar_studio_pull_disabled;
alter table public.radar_studio_state rename to radar_studio_state_archived;
alter table public.radar_studio_state_history rename to radar_studio_state_history_archived;
commit;
