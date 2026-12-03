-- Check the catalog after applying in a disposable PostgreSQL laboratory.
DO $verify$
DECLARE relation_name text;
BEGIN
  FOR relation_name IN SELECT tablename FROM pg_tables WHERE schemaname='nexa_efficiency' LOOP
    IF NOT (SELECT c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='nexa_efficiency' AND c.relname=relation_name)
       OR has_table_privilege('anon', 'nexa_efficiency.'||relation_name, 'SELECT,INSERT,UPDATE,TRUNCATE')
       OR has_table_privilege('authenticated', 'nexa_efficiency.'||relation_name, 'SELECT,INSERT,UPDATE,TRUNCATE')
       OR has_table_privilege('service_role', 'nexa_efficiency.'||relation_name, 'SELECT,INSERT,UPDATE,TRUNCATE') THEN
      RAISE EXCEPTION 'Unprotected relation %',relation_name;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_tables WHERE schemaname='nexa_efficiency')<>6
    OR has_function_privilege('authenticated','public.nexa_efficiency_append(uuid,jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.nexa_efficiency_read(date,date)','EXECUTE')
    OR has_function_privilege('service_role','public.nexa_efficiency_read(date,date)','EXECUTE')
    OR has_function_privilege('anon','public.nexa_efficiency_set_budget(bigint,bigint,integer)','EXECUTE')
    OR has_function_privilege('service_role','public.nexa_efficiency_set_budget(bigint,bigint,integer)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.nexa_efficiency_append(uuid,jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.nexa_efficiency_read(date,date)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.nexa_efficiency_set_budget(bigint,bigint,integer)','EXECUTE') THEN
    RAISE EXCEPTION 'Invalid RPC privilege boundary';
  END IF;
END
$verify$;
