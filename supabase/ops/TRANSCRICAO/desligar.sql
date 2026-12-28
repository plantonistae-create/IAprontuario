-- Para de guardar transcrições em todas as contas. Não apaga nada. A limpeza diária do prazo (cron nexa-transcricoes-prazo) continua.
begin;
revoke execute on function public.nexa_transcricao_guardar(uuid, text, text, text) from authenticated;
delete from public.nexa_transcricao_contas;
commit;
-- Para religar: grant execute de volta e incluir a conta em nexa_transcricao_contas.
