-- NEXA Efficiency 2.0. REVIEW ONLY. Apply only in a disposable database.
BEGIN;

CREATE SCHEMA nexa_efficiency;
REVOKE ALL ON SCHEMA nexa_efficiency FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE nexa_efficiency.events (
  event_id uuid PRIMARY KEY,
  doctor_id uuid NOT NULL,
  encounter_id uuid,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provider text NOT NULL CHECK (provider ~ '^[a-z][a-z0-9_-]{0,31}$'),
  model text NOT NULL CHECK (model ~ '^[A-Za-z0-9._-]{1,80}$'),
  feature text NOT NULL CHECK (feature IN (
    'realtime.transcription','final.transcription','realtime.radar',
    'clinical.documentation','clinical.assistance','complementary','other'
  )),
  audio_ms bigint CHECK (audio_ms BETWEEN 0 AND 86400000),
  input_tokens bigint CHECK (input_tokens BETWEEN 0 AND 100000000),
  output_tokens bigint CHECK (output_tokens BETWEEN 0 AND 100000000),
  cached_tokens bigint CHECK (cached_tokens IS NULL OR (input_tokens IS NOT NULL AND cached_tokens BETWEEN 0 AND input_tokens)),
  billable_requests integer CHECK (billable_requests BETWEEN 0 AND 100),
  attempt_kind text NOT NULL CHECK (attempt_kind IN ('initial','retry','reprocess','unknown')),
  price_version text CHECK (price_version ~ '^[a-zA-Z0-9._-]{1,60}$'),
  estimated_nusd bigint CHECK (estimated_nusd BETWEEN 0 AND 100000000000),
  usage_source text NOT NULL CHECK (usage_source IN ('provider','unreported')),
  status text NOT NULL CHECK (status IN ('success','error','unknown')),
  CHECK ((estimated_nusd IS NULL) OR
    (price_version IS NOT NULL AND usage_source = 'provider'
      AND (input_tokens IS NOT NULL OR output_tokens IS NOT NULL OR audio_ms IS NOT NULL)))
);
CREATE INDEX efficiency_events_date ON nexa_efficiency.events (occurred_at DESC, event_id DESC);

-- One immutable revision per change. An advisory lock serializes concurrent editor saves.
CREATE TABLE nexa_efficiency.budgets (
  revision integer PRIMARY KEY CHECK (revision > 0),
  weekly_nusd bigint NOT NULL CHECK (weekly_nusd BETWEEN 1 AND 100000000000000),
  monthly_nusd bigint CHECK (monthly_nusd BETWEEN 1 AND 100000000000000),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid
);
INSERT INTO nexa_efficiency.budgets (revision, weekly_nusd) VALUES (1,10000000000);

-- Inputs imported by financial custody only, with no web-facing writer or vendor credentials.
CREATE TABLE nexa_efficiency.fx (
  as_of date PRIMARY KEY,
  brl_per_usd numeric(12,6) NOT NULL CHECK (brl_per_usd > 0 AND brl_per_usd <= 1000),
  source text NOT NULL CHECK (source = 'Banco Central do Brasil · PTAX venda'),
  receipt_sha256 text NOT NULL CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE nexa_efficiency.billing_windows (
  provider text NOT NULL CHECK (provider ~ '^[a-z][a-z0-9_-]{0,31}$'),
  start_on date NOT NULL,
  end_on date NOT NULL,
  billed_nusd bigint NOT NULL CHECK (billed_nusd BETWEEN 0 AND 100000000000000),
  verified_at timestamptz NOT NULL,
  receipt_sha256 text NOT NULL CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (provider,start_on,end_on),
  CHECK (end_on - start_on BETWEEN 0 AND 366)
);
-- Optional itemized receipt. An account-level invoice never creates these rows.
CREATE TABLE nexa_efficiency.event_settlements (
  event_id uuid PRIMARY KEY REFERENCES nexa_efficiency.events(event_id),
  billed_nusd bigint NOT NULL CHECK (billed_nusd BETWEEN 0 AND 100000000000),
  verified_at timestamptz NOT NULL,
  receipt_sha256 text NOT NULL CHECK (receipt_sha256 ~ '^[0-9a-f]{64}$')
);
CREATE TABLE nexa_efficiency.optimizations (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9_-]{1,48}$'),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 100 AND label !~ '[[:cntrl:]]'),
  before_start date NOT NULL,
  before_end date NOT NULL,
  after_start date NOT NULL,
  after_end date NOT NULL,
  CHECK (before_start <= before_end AND before_end < after_start AND after_start <= after_end)
);

ALTER TABLE nexa_efficiency.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexa_efficiency.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexa_efficiency.fx ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexa_efficiency.billing_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexa_efficiency.optimizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE nexa_efficiency.event_settlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA nexa_efficiency FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION nexa_efficiency.admin_actor()
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path TO pg_catalog AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT EXISTS (
    SELECT FROM public.profiles p WHERE p.id=actor AND p.access_status='active' AND p.is_admin IS TRUE
  ) THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED' USING ERRCODE='42501';
  END IF;
  RETURN actor;
END
$$;
REVOKE ALL ON FUNCTION nexa_efficiency.admin_actor() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION nexa_efficiency.budget_snapshot()
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO pg_catalog AS $$
  SELECT to_jsonb(current_budget) || jsonb_build_object('history', (
    SELECT jsonb_agg(to_jsonb(recent) ORDER BY recent.revision DESC)
    FROM nexa_efficiency.budgets recent
  )) FROM (SELECT revision,weekly_nusd,monthly_nusd FROM nexa_efficiency.budgets
     ORDER BY revision DESC LIMIT 1) current_budget
$$;
REVOKE ALL ON FUNCTION nexa_efficiency.budget_snapshot() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.nexa_efficiency_append(p_actor uuid, p_event jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE candidate nexa_efficiency.events;
DECLARE existing nexa_efficiency.events;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT FROM public.profiles p WHERE p.id=p_actor AND p.access_status='active') THEN
    RAISE EXCEPTION 'ACTOR_NOT_AUTHORIZED' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_event) IS DISTINCT FROM 'object' OR octet_length(p_event::text)>4096 THEN
    RAISE EXCEPTION 'INVALID_EVENT' USING ERRCODE='22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_event) AS k
     WHERE k NOT IN ('event_id','encounter_id','occurred_at','provider','model','feature','audio_ms','input_tokens',
       'output_tokens','cached_tokens','billable_requests','attempt_kind','price_version','estimated_nusd','usage_source','status')) THEN
    RAISE EXCEPTION 'INVALID_EVENT_FIELDS' USING ERRCODE='22023';
  END IF;
  candidate := jsonb_populate_record(NULL::nexa_efficiency.events,p_event);
  candidate.doctor_id := p_actor;
  candidate.recorded_at := clock_timestamp();
  IF candidate.occurred_at IS NULL OR NOT isfinite(candidate.occurred_at)
       OR candidate.occurred_at > candidate.recorded_at + interval '5 minutes' THEN
    RAISE EXCEPTION 'INVALID_EVENT_TIME' USING ERRCODE='22023';
  END IF;
  INSERT INTO nexa_efficiency.events SELECT candidate.* ON CONFLICT (event_id) DO NOTHING;
  IF FOUND THEN RETURN jsonb_build_object('recorded',true,'duplicate',false); END IF;

  SELECT * INTO existing FROM nexa_efficiency.events e WHERE e.event_id=candidate.event_id;
  -- The first accepted occurrence fixes the calendar bucket. Edge retries may report a later observation timestamp.
  IF existing.event_id IS NULL OR
     (to_jsonb(existing) - ARRAY['occurred_at','recorded_at']) <>
     (to_jsonb(candidate) - ARRAY['occurred_at','recorded_at']) THEN
    RAISE EXCEPTION 'EVENT_ID_CONFLICT' USING ERRCODE='23505';
  END IF;
  RETURN jsonb_build_object('recorded',true,'duplicate',true);
END
$$;

CREATE FUNCTION public.nexa_efficiency_read(p_start date, p_end date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE local_today date := (statement_timestamp() AT TIME ZONE 'America/Campo_Grande')::date;
DECLARE first_day date := coalesce(p_start,local_today - 365);
DECLARE last_day date := coalesce(p_end,local_today);
DECLARE output jsonb;
BEGIN
  PERFORM nexa_efficiency.admin_actor();
  IF NOT isfinite(first_day) OR NOT isfinite(last_day) OR
       last_day-first_day NOT BETWEEN 0 AND 365 OR last_day>local_today THEN
    RAISE EXCEPTION 'RANGE_TOO_LARGE' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(selected) ORDER BY selected.occurred_at DESC, selected.event_id DESC),'[]'::jsonb)
    INTO output
  FROM (SELECT e.event_id,e.doctor_id,e.encounter_id,e.occurred_at,e.provider,e.model,e.feature,e.audio_ms,e.input_tokens,
          e.output_tokens,e.cached_tokens,e.billable_requests,e.attempt_kind,e.price_version,e.estimated_nusd,e.usage_source,e.status,
          s.billed_nusd
        FROM nexa_efficiency.events e
        LEFT JOIN nexa_efficiency.event_settlements s ON s.event_id=e.event_id
        WHERE e.occurred_at >= (first_day::timestamp AT TIME ZONE 'America/Campo_Grande')
          AND e.occurred_at < ((last_day + 1)::timestamp AT TIME ZONE 'America/Campo_Grande')
        ORDER BY e.occurred_at DESC,e.event_id DESC LIMIT 10001) selected;
  IF jsonb_array_length(output)>10000 THEN
    RAISE EXCEPTION 'RANGE_TOO_LARGE' USING ERRCODE='22023';
  END IF;
  RETURN jsonb_build_object(
    'events',output,
    'doctors',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,
        'name',left(regexp_replace(coalesce(p.display_name,''), '[[:cntrl:]]','','g'),100))
        ORDER BY p.display_name,p.id),'[]'::jsonb)
      FROM public.profiles p WHERE p.clinical_access IS TRUE OR EXISTS (
        SELECT FROM jsonb_array_elements(output) e WHERE e->>'doctor_id'=p.id::text
      )),
    'budget',nexa_efficiency.budget_snapshot(),
    'fx',(SELECT jsonb_build_object('as_of',f.as_of,'source',f.source,'brl_per_usd',f.brl_per_usd)
          FROM nexa_efficiency.fx f WHERE f.as_of <= local_today ORDER BY f.as_of DESC LIMIT 1),
    'reconciliations',(SELECT coalesce(jsonb_agg(jsonb_build_object('provider',w.provider,
      'start',w.start_on,'end',w.end_on,'billed_nusd',w.billed_nusd,'verified_at',w.verified_at,
      'receipt_sha256',w.receipt_sha256,'source','provider_invoice') ORDER BY w.start_on,w.provider),'[]'::jsonb)
      FROM nexa_efficiency.billing_windows w WHERE w.start_on<=last_day AND w.end_on>=first_day
        AND NOT EXISTS (SELECT 1 FROM nexa_efficiency.billing_windows other WHERE other.provider=w.provider
          AND (other.start_on,other.end_on)<>(w.start_on,w.end_on) AND other.start_on<=w.end_on AND other.end_on>=w.start_on)),
    'optimization_markers',(SELECT coalesce(jsonb_agg(to_jsonb(marker) ORDER BY marker.after_start),'[]'::jsonb)
      FROM nexa_efficiency.optimizations marker WHERE marker.before_end<=last_day AND marker.after_start>=first_day),
    'coverage',jsonb_build_object('complete',true,'start',first_day,'end',last_day,
      'all_provider_paths',false,'direct_webrtc','UNVERIFIED_CLIENT_ONLY','source','server_provider_telemetry','currency','USD')
  );
END
$$;

CREATE FUNCTION public.nexa_efficiency_set_budget(p_weekly_nusd bigint, p_monthly_nusd bigint, p_expected_revision integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $$
DECLARE actor uuid := nexa_efficiency.admin_actor();
DECLARE current_budget nexa_efficiency.budgets;
BEGIN
  IF p_weekly_nusd IS NULL OR p_weekly_nusd NOT BETWEEN 1 AND 100000000000000 OR
     (p_monthly_nusd IS NOT NULL AND p_monthly_nusd NOT BETWEEN 1 AND 100000000000000) OR
     p_expected_revision IS NULL OR p_expected_revision<1 THEN
    RAISE EXCEPTION 'INVALID_BUDGET' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(67103861,1);
  SELECT * INTO STRICT current_budget FROM nexa_efficiency.budgets ORDER BY revision DESC LIMIT 1;
  IF current_budget.revision<>p_expected_revision THEN
    RAISE EXCEPTION 'BUDGET_REVISION_CONFLICT' USING ERRCODE='40001';
  END IF;
  IF (current_budget.weekly_nusd,current_budget.monthly_nusd) IS DISTINCT FROM (p_weekly_nusd,p_monthly_nusd) THEN
    INSERT INTO nexa_efficiency.budgets(revision,weekly_nusd,monthly_nusd,actor_id)
      VALUES(current_budget.revision+1,p_weekly_nusd,p_monthly_nusd,actor);
  END IF;
  RETURN nexa_efficiency.budget_snapshot();
END
$$;

REVOKE ALL ON FUNCTION public.nexa_efficiency_append(uuid,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.nexa_efficiency_read(date,date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.nexa_efficiency_set_budget(bigint,bigint,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.nexa_efficiency_append(uuid,jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.nexa_efficiency_read(date,date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.nexa_efficiency_set_budget(bigint,bigint,integer) TO authenticated;
COMMIT;
