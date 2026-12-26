-- Desliga as preferências na conta sem apagar nada. O NEXA volta a usar só a cópia do navegador.
begin;
revoke execute on function public.nexa_prefs_load(uuid), public.nexa_prefs_save(uuid, bigint, jsonb) from authenticated;
commit;
-- Para religar: grant execute on function public.nexa_prefs_load(uuid), public.nexa_prefs_save(uuid, bigint, jsonb) to authenticated;
