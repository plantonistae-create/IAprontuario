import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createEfficiencyHandler } from '../../supabase/functions/efficiency-costs/handler.mjs';
import { migration, schemaDirectory, sqlLiteral as q, withFinancePostgresLab } from './postgres.mjs';

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001';
const DOCTOR = 'bbbbbbbb-0000-4000-8000-000000000002';
const DISABLED = 'cccccccc-0000-4000-8000-000000000003';
const OTHER = 'dddddddd-0000-4000-8000-000000000004';
const ENCOUNTER = 'eeeeeeee-0000-4000-8000-000000000001';
const origin = 'https://nexa-efficiency.invalid';
const stamp = '2026-11-30T04:00:00.000Z'; // Midnight in Campo Grande.
const profileRows = {
  [ADMIN]: { is_admin: true, access_status: 'active' },
  [DOCTOR]: { is_admin: false, access_status: 'active' },
  [DISABLED]: { is_admin: true, access_status: 'disabled' },
};
const numberId = n => '11111111-0000-4000-8000-' + String(n).padStart(12, '0');
const event = (n, props = {}) => ({
  event_id: numberId(n), encounter_id: ENCOUNTER, occurred_at: stamp, provider: 'openai',
  model: 'synthetic-usage-model', feature: 'final.transcription', audio_ms: 42000, input_tokens: null,
  output_tokens: null, cached_tokens: null, billable_requests: 1, attempt_kind: 'initial',
  price_version: 'synthetic-2026-11', estimated_nusd: 4_200_000, usage_source: 'provider', status: 'success', ...props,
});
const profileSchema = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  GRANT USAGE ON SCHEMA auth TO authenticated;
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, is_admin boolean NOT NULL,
     access_status text NOT NULL, display_name text NOT NULL, clinical_access boolean NOT NULL);
  INSERT INTO public.profiles VALUES
  ('${ADMIN}',true,'active','Admin sintético',false),
  ('${DOCTOR}',false,'active','Peri · fixture',true),
  ('${OTHER}',false,'active','Éder · fixture',true),
  ('${DISABLED}',true,'disabled','Admin inativo',false);
`;

function connection(lab, role, subject = null) {
  assert.ok(['anon','authenticated','service_role'].includes(role));
  return expression => lab.sql(`BEGIN; SET LOCAL ROLE ${role};
    SELECT set_config('request.jwt.claim.sub',${q(subject ?? '')},true);
    SELECT ${expression}; COMMIT;`);
}
const append = (conn, actor, payload) => JSON.parse(conn(
  `public.nexa_efficiency_append(${q(actor)},${q(JSON.stringify(payload))}::jsonb)`));

test('Efficiency PostgreSQL 16 / HTTP handler, only private Unix socket', async t => withFinancePostgresLab(async lab => {
  lab.sql(profileSchema);
  lab.sql(readFileSync(migration, 'utf8'));
  lab.sql(readFileSync(join(schemaDirectory, 'verify.REVIEW-ONLY.sql'), 'utf8'));
  console.log(JSON.stringify({postgres:lab.version,synthetic:true,tcp:false,transport:'private Unix socket'}));
  const service = connection(lab, 'service_role');
  const physician = connection(lab, 'authenticated', DOCTOR);
  const admin = connection(lab, 'authenticated', ADMIN);
  const anon = connection(lab, 'anon');
  const disabled = connection(lab, 'authenticated', DISABLED);
  const read = (conn, start = '2026-11-29', end = '2026-11-30') => JSON.parse(conn(
    `public.nexa_efficiency_read(${q(start)},${q(end)})`));

  await t.test('privileges distinguish recorder and active administrator', () => {
    assert.throws(() => append(physician, DOCTOR, event(1)), /permission denied/);
    assert.throws(() => append(service, DISABLED, event(1)), /ACTOR_NOT_AUTHORIZED/);
    assert.throws(() => read(physician), /ADMIN_REQUIRED/);
    assert.throws(() => read(disabled), /ADMIN_REQUIRED/);
    assert.throws(() => read(anon), /permission denied/);
    assert.throws(() => read(service), /permission denied/);
    assert.throws(() => service('(SELECT count(*) FROM nexa_efficiency.events)'), /permission denied/);
  });

  await t.test('stable duplicate, conflicting receipt, extra field and another physician', () => {
    assert.deepEqual(append(service, DOCTOR, event(1)), { recorded: true, duplicate: false });
    assert.deepEqual(append(service, DOCTOR, event(1, { occurred_at: '2026-11-30T05:00:00Z' })),
      { recorded: true, duplicate: true });
    assert.throws(() => append(service, OTHER, event(1)), /EVENT_ID_CONFLICT/);
    assert.throws(() => append(service, DOCTOR, event(1, { estimated_nusd: 1 })), /EVENT_ID_CONFLICT/);
    assert.throws(() => append(service, DOCTOR, event(2, { doctor_id: OTHER })), /INVALID_EVENT_FIELDS/);
    assert.throws(() => append(service, DOCTOR, event(2, { transcript: 'synthetic-field-denied' })), /INVALID_EVENT_FIELDS/);
    assert.throws(() => append(service, DOCTOR, event(2, { price_version: null })), /check constraint/);
    assert.equal(append(service, DOCTOR, event(2, {
      encounter_id: null, price_version: null, estimated_nusd: null, status: 'error',
      usage_source: 'unreported', billable_requests: null, audio_ms: null, attempt_kind: 'retry',
    })).recorded, true);
    assert.equal(append(service, OTHER, event(3, {
      occurred_at: '2026-11-30T03:59:59Z', attempt_kind: 'reprocess',
    })).recorded, true);
  });

  await t.test('Campo Grande range, unpriced/unaligned events and physician directory', () => {
    const after = read(admin,'2026-11-30','2026-11-30');
    const before = read(admin,'2026-11-29','2026-11-29');
    assert.deepEqual(after.events.map(row => row.event_id).sort(), [numberId(1),numberId(2)]);
    assert.equal(after.events.find(row => row.event_id === numberId(1)).doctor_id, DOCTOR);
    assert.equal(after.events.find(row => row.event_id === numberId(2)).estimated_nusd, null);
    assert.equal(after.events.find(row => row.event_id === numberId(2)).encounter_id, null);
    assert.equal(before.events[0].doctor_id, OTHER);
    assert.deepEqual(after.doctors.map(row => row.id).sort(), [DOCTOR,OTHER]);
    assert.equal(after.coverage.all_provider_paths, false);
    assert.equal(after.budget.weekly_nusd, 10_000_000_000);
    assert.equal(after.budget.monthly_nusd, null);
    assert.throws(() => read(admin,'2025-01-01','2026-11-30'), /RANGE_TOO_LARGE/);
  });

  await t.test('budget revision causality, explicit authority and history retained', () => {
    assert.throws(() => physician('public.nexa_efficiency_set_budget(12000000000,NULL,1)'), /ADMIN_REQUIRED/);
    const update = JSON.parse(admin('public.nexa_efficiency_set_budget(12000000000,48000000000,1)'));
    assert.equal(update.revision, 2);
    assert.equal(update.history[0].actor_id, ADMIN);
    assert.equal(update.history[1].weekly_nusd, 10_000_000_000);
    assert.throws(() => admin('public.nexa_efficiency_set_budget(9000000000,NULL,1)'), /BUDGET_REVISION_CONFLICT/);
    assert.equal(JSON.parse(admin('public.nexa_efficiency_set_budget(12000000000,48000000000,2)')).revision, 2);
  });

  await t.test('reconciled provider aggregate and sourced FX remain separate from medical ledger', () => {
    lab.sql(`INSERT INTO nexa_efficiency.fx VALUES ('2026-11-30',5.1234,'Banco Central do Brasil · PTAX venda',repeat('a',64));
      INSERT INTO nexa_efficiency.billing_windows VALUES ('openai','2026-11-29','2026-11-30',99000000,now(),repeat('b',64));
      INSERT INTO nexa_efficiency.optimizations VALUES ('synthetic-1','Otimização sintética','2026-11-29','2026-11-29','2026-11-30','2026-11-30');`);
    const snapshot = read(admin);
    assert.deepEqual(snapshot.fx, { as_of:'2026-11-30', brl_per_usd:5.1234, source:'Banco Central do Brasil · PTAX venda' });
    assert.equal(snapshot.reconciliations[0].billed_nusd, 99000000);
    assert.ok(snapshot.events.every(row => row.billed_nusd === null));
    lab.sql(`INSERT INTO nexa_efficiency.event_settlements VALUES ('${numberId(1)}', 4100000, now(), repeat('d',64));`);
    const withReceipt = read(admin).events;
    assert.deepEqual(withReceipt.filter(row => row.billed_nusd !== null).map(row => row.event_id), [numberId(1)]);
    assert.equal(withReceipt.find(row => row.event_id === numberId(1)).billed_nusd, 4100000);
    assert.equal(snapshot.optimization_markers[0].id, 'synthetic-1');
    lab.sql("INSERT INTO nexa_efficiency.billing_windows VALUES ('openai','2026-11-30','2026-11-30',9000000,now(),repeat('c',64));");
    assert.deepEqual(read(admin).reconciliations, [], 'overlapping invoices must not appear as settled sums');
  });

  await t.test('HTTP auth, SQL authorization, budget types and error privacy', async () => {
    const handle = createEfficiencyHandler({ allowedOrigin:origin, sessionClient(authorization) {
      const subject = authorization.slice(7);
      return {
        auth: { getUser: async () => ({ data: { user: profileRows[subject] ? { id: subject } : null } }) },
        from: () => ({ select: () => ({ eq: (_field,id) => ({ single: async () => ({ data: profileRows[id] }) }) }) }),
        rpc: async (proc,args) => {
          try {
            assert.match(proc,/^nexa_efficiency_(?:read|set_budget)$/u);
            return { data: JSON.parse(connection(lab,'authenticated',subject)(
              proc==='nexa_efficiency_read'
                ? `public.${proc}(${q(args.p_start)},${q(args.p_end)})`
                : `public.${proc}(${args.p_weekly_nusd},${args.p_monthly_nusd??'NULL'},${args.p_expected_revision})`)) };
          } catch (error) {
            return { error: { message: /BUDGET_REVISION_CONFLICT/.test(error.message)
              ? 'BUDGET_REVISION_CONFLICT' : 'SQL_SYNTHETIC_ERROR_INTERNAL' } };
          }
        },
      };
    } });
    const request = (suffix='', subject=null, extras={}) => handle(new Request(origin+'/functions/v1/efficiency-costs'+suffix,{
      ...extras, headers:{ origin, ...(subject ? { authorization:'Bearer '+subject } : {}), ...extras.headers },
    }));
    assert.equal((await request()).status,401);
    assert.equal((await request('',DOCTOR)).status,403);
    assert.equal((await request('',DISABLED)).status,403);
    assert.equal((await request('',ADMIN,{headers:{origin:'https://other.invalid'}})).status,403);
    assert.equal((await request('',null,{method:'OPTIONS'})).status,204);
    assert.equal((await request('?start=2026-02-30&end=2026-11-30',ADMIN)).status,400);
    assert.equal((await request('?start=2020-01-01&end=2026-11-30',ADMIN)).status,413);
    assert.equal((await request('?start=2026-11-29&end=2026-11-30&start=2026-11-01',ADMIN)).status,400);
    const success=await request('?start=2026-11-29&end=2026-11-30',ADMIN);
    assert.equal(success.status,200);
    assert.equal(success.headers.get('cache-control'),'private, no-store');
    assert.equal((await success.json()).events.length,3);
    const update = body => request('',ADMIN,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await update({ expected_revision:2,weekly_nusd:'11000000000',monthly_nusd:null })).status,400);
    assert.equal((await update({ expected_revision:2,weekly_nusd:1e10,monthly_nusd:null,note:'x'.repeat(3000) })).status,400);
    const newBudget = await update({ expected_revision:2,weekly_nusd:11000000000,monthly_nusd:null });
    assert.equal(newBudget.status,200);
    assert.equal((await newBudget.json()).budget.revision,3);
    const stale = await update({ expected_revision:2,weekly_nusd:9000000000,monthly_nusd:null });
    assert.equal(stale.status,409);
    assert.equal((await stale.json()).code,'BUDGET_REVISION_CONFLICT');
  });

  await t.test('rollback denies all RPCs and preserves stored evidence', () => {
    lab.sql(readFileSync(join(schemaDirectory, 'rollback.REVIEW-ONLY.sql'), 'utf8'));
    assert.throws(() => read(admin), /permission denied/);
    assert.throws(() => append(service,DOCTOR,event(4)), /permission denied/);
    assert.equal(lab.sql('SELECT count(*) FROM nexa_efficiency.events;'), '3');
    assert.equal(lab.sql('SELECT count(*) FROM nexa_efficiency.budgets;'), '3');
  });
}));
