-- Disable collection and the administrative surface. Preserve tables, history, and all receipts.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.nexa_efficiency_append(uuid,jsonb) FROM service_role;
REVOKE EXECUTE ON FUNCTION public.nexa_efficiency_read(date,date) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.nexa_efficiency_set_budget(bigint,bigint,integer) FROM authenticated;
COMMIT;
