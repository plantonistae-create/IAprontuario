import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { efficiencyRecorder, observeTransport } from '../supabase/functions/_shared/nexa-efficiency-collector.mjs';
import { PRICE_VERSION } from '../supabase/functions/_shared/nexa-efficiency-pricing.mjs';

const doctor = '11001100-1100-4100-8100-001100110011';
const other = '22002200-2200-4200-8200-002200220022';
const encounter = '33003300-3300-4300-8300-003300330033';
const sent = 'synthetic-provider-request';
const privateCanary = 'DADO-SINTETICO-NAO-EXPORTAR';
const configuration = {
  NEXA_EFFICIENCY_COLLECT: '1',
  NEXA_EFFICIENCY_HMAC_KEY: 'a2'.repeat(32),
  SUPABASE_URL: 'http://localhost:9999',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-lab-value',
};
const provider = (code = 200, requestId = sent) =>
  new Response(privateCanary, { status: code, headers: requestId ? { 'x-request-id': requestId } : undefined });

function lab({ actorId = doctor, encounterId = encounter, vars = configuration, reply = {} } = {}) {
  const rows = [], tasks = [], warnings = [];
  let clients = 0;
  const record = efficiencyRecorder({
    actorId, encounterId, env: name => vars[name], waitUntil: task => tasks.push(task),
    warn: message => warnings.push(message),
    createClient: (url, key, options) => {
      clients++;
      assert.equal(url, configuration.SUPABASE_URL);
      assert.equal(key, configuration.SUPABASE_SERVICE_ROLE_KEY);
      assert.deepEqual(options, {auth: {persistSession:false,autoRefreshToken:false}});
      return {rpc: (name, value) => ({ abortSignal(signal) {
        assert.equal(name, 'nexa_efficiency_append');
        assert.ok(signal instanceof AbortSignal);
        rows.push(value);
        return Promise.resolve(typeof reply === 'function' ? reply(rows.length) : reply);
      }})};
    },
  });
  return { record, rows, warnings, flush: async () => Promise.all(tasks), clients: () => clients };
}

const text = { feature: 'clinical.documentation', model: 'gpt-5.6-terra', upstream: provider(),
  usage: { input_tokens: 150, output_tokens: 12, input_tokens_details: { cached_tokens: 40 } } };

test('vetoed identity or disabled collector never creates a financial client', async () => {
  for (const scenario of [{ actorId: 'body-forgery' }, { vars: { ...configuration, NEXA_EFFICIENCY_COLLECT: '0' } }]) {
    const t = lab(scenario);
    t.record(text);
    await t.flush();
    assert.equal(t.clients(), 0);
    assert.deepEqual(t.rows, []);
  }
});

test('provider receipt is redacted with scoped encounter pseudonym and exact standard token pricing', async () => {
  const t = lab();
  t.record({ ...text,
    usage: { ...text.usage, patient_name: privateCanary, transcript: privateCanary, encounter_id: other },
    doctor_id: other, encounter_id: other, body: privateCanary,
  });
  await t.flush();
  assert.equal(t.rows.length, 1);
  const [{ p_actor, p_event }] = t.rows;
  assert.equal(p_actor, doctor);
  assert.deepEqual(Object.keys(p_event).sort(), [
    'attempt_kind', 'audio_ms', 'billable_requests', 'cached_tokens', 'encounter_id', 'estimated_nusd',
    'event_id', 'feature', 'input_tokens', 'model', 'occurred_at', 'output_tokens', 'price_version',
    'provider', 'status', 'usage_source',
  ]);
  assert.equal(p_event.estimated_nusd, 110 * 2000 + 40 * 200 + 12 * 12000);
  assert.equal(p_event.price_version, PRICE_VERSION);
  assert.equal(p_event.billable_requests, 1);
  assert.equal(p_event.status, 'success');
  assert.equal(p_event.usage_source, 'provider');
  const encoded = JSON.stringify(t.rows);
  for (const forbidden of [privateCanary, encounter, other, sent, configuration.SUPABASE_SERVICE_ROLE_KEY]) {
    assert.ok(!encoded.includes(forbidden));
  }
});

test('same receipt gives one ledger key, another provider call keeps its own retry identity', async () => {
  const t = lab();
  t.record(text);
  t.record(text);
  t.record({ ...text, upstream: provider(200, 'synthetic-retry'), attemptKind:'retry' });
  await t.flush();
  const [a, repeated, retry] = t.rows.map(row => row.p_event);
  assert.equal(a.event_id, repeated.event_id);
  assert.notEqual(a.event_id, retry.event_id);
  assert.equal(a.encounter_id, retry.encounter_id);
  assert.equal(a.attempt_kind, 'unknown');
  assert.equal(retry.attempt_kind, 'retry');
  assert.equal(t.clients(), 1);
});

test('same encounter token is correctly isolated across physicians; missing binding stays unattributed', async () => {
  const a = lab(), b = lab({ actorId: other }), unattributed = lab({ encounterId: 'not-confirmed' });
  for (const t of [a,b,unattributed]) t.record(text);
  await Promise.all([a.flush(), b.flush(), unattributed.flush()]);
  assert.notEqual(a.rows[0].p_event.encounter_id, b.rows[0].p_event.encounter_id);
  assert.equal(b.rows[0].p_actor, other);
  assert.equal(unattributed.rows[0].p_event.encounter_id, null);
});

test('duration estimates use provider time, audio and text token tariffs use the known split', async () => {
  const t = lab();
  t.record({ feature:'final.transcription', model:'gpt-4o-transcribe', upstream:provider(200,'duration'),
    usage:{ type:'duration', seconds:48.125 } });
  t.record({ feature:'realtime.transcription', model:'gpt-4o-mini-transcribe', upstream:provider(200,'mini'),
    usage:{ type:'duration', seconds:18.5 } });
  t.record({ feature:'final.transcription', model:'gpt-4o-transcribe', upstream:provider(200,'split'),
    usage:{ input_tokens:95, output_tokens:20, input_token_details:{audio_tokens:80,text_tokens:15} } });
  t.record({ feature:'complementary', model:'gpt-4o-transcribe-diarize', upstream:provider(200,'speakers'),
    seconds:18.5 });
  await t.flush();
  const [full, mini, split, speakers] = t.rows.map(row => row.p_event);
  assert.deepEqual([full.audio_ms, mini.audio_ms, split.audio_ms, speakers.audio_ms], [48125,18500,null,18500]);
  assert.deepEqual([full.estimated_nusd, mini.estimated_nusd, split.estimated_nusd, speakers.estimated_nusd],
    [4_812_500, 925_000, 717_500, null]);
  assert.equal(speakers.usage_source,'provider');
});

test('incomplete counters, unsupported pricing and transport uncertainty stay unknown, never zero', async () => {
  const t = lab();
  t.record({ ...text, usage: {input_tokens:150,output_tokens:12,input_tokens_details:{cached_tokens:151}} });
  t.record({ ...text, serviceTier: 'priority' });
  t.record({ ...text, usage: {...text.usage,input_tokens:272001} });
  t.record({ ...text, actualModel:'new-unlisted-model' });
  t.record({ ...text, provider:'gemini', actualModel:'gemini-x',
    usage: {promptTokenCount:500,candidatesTokenCount:25,cachedContentTokenCount:200} });
  t.record({ feature:'realtime.transcription', model:'gpt-realtime-2.1-mini', upstream:provider(201,'webrtc') });
  t.record({ feature:'realtime.radar', model:'gpt-5.6-luna', upstream:provider(502,'error') });
  const network = new Error(privateCanary);
  await assert.rejects(observeTransport(Promise.reject(network), t.record, {
    feature:'final.transcription',model:'gpt-4o-transcribe',
  }), e => e === network);
  await t.flush();
  const rows = t.rows.map(row => row.p_event);
  assert.equal(rows.length,8);
  assert.ok(rows.every(row=>row.estimated_nusd===null&&row.price_version===null));
  assert.deepEqual(rows.slice(4).map(row=>[row.status,row.usage_source,row.billable_requests]),
    [['success','provider',1],['success','unreported',null],['error','unreported',null],['unknown','unreported',null]]);
  assert.ok(!JSON.stringify(rows).includes(privateCanary));
});

test('a lost write ACK retries exactly once with the same immutable financial row', async () => {
  const t = lab({ reply:n=>n===1?{status:0,error:new Error(privateCanary)}:{data:{duplicate:true}} });
  assert.equal(t.record(text), undefined);
  await t.flush();
  assert.equal(t.rows.length,2);
  assert.deepEqual(...t.rows);
  assert.deepEqual(t.warnings,[]);
});

test('database rejection is non-blocking and logs a fixed code without secrets', async () => {
  const t = lab({ reply:{error:new Error(privateCanary)} });
  assert.equal(t.record(text), undefined);
  await t.flush();
  assert.deepEqual(t.warnings, ['nexa_efficiency_write_unavailable']);
});

test('Edge hooks parse, retain the 423 early gate and do not bypass server identity verification', () => {
  for (const edge of ['process-consultation','realtime-call','realtime-radar','consultation-speakers']) {
    const file = new URL('../supabase/functions/'+edge+'/index.ts',import.meta.url);
    const source = readFileSync(file, 'utf8');
    const stripped = stripTypeScriptTypes(source);
    // This check removes import declarations only; no handler is imported or dispatched.
    assert.doesNotThrow(() => new Function(stripped.replace(/^import .*;$/gm, '')));
    assert.ok(source.indexOf('external_ai_authorized: false') >= 0 || source.indexOf('external_ai_authorized:false') >= 0);
    assert.match(source, /auth(?:\s*\.\s*)getUser\(\)/);
    assert.ok(source.includes('efficiencyRecorder({'));
    const gateStart = source.lastIndexOf('assistanceGate({');
    assert.ok(gateStart > 0 && gateStart < source.indexOf('efficiencyRecorder({'));
  }
});

test('Radar sends one request but leaves distinct concurrent encounters unattributed', async () => {
  const { createRadarInFlightCoalescer } = await import('../supabase/functions/realtime-radar/inflight.mjs');
  const coalesce = createRadarInFlightCoalescer(64, () => {});
  let providerCalls = 0;
  const sameKey = 'b'.repeat(64);
  let ledger;
  const execute = (scope) => {
    providerCalls++;
    ledger = lab({encounterId:scope});
    ledger.record(text);
    return 'same synthetic result';
  };
  const a = coalesce(sameKey, execute, encounter);
  const b = coalesce(sameKey, execute, '44004400-4400-4400-8400-004400440044');
  assert.equal(a, b);
  assert.deepEqual(await Promise.all([a,b]), ['same synthetic result','same synthetic result']);
  await ledger.flush();
  assert.equal(providerCalls,1);
  assert.equal(ledger.rows.length,1);
  assert.equal(ledger.rows[0].p_actor,doctor);
  assert.equal(ledger.rows[0].p_event.encounter_id,null);
  await coalesce(sameKey, execute, encounter);
  await ledger.flush();
  assert.equal(providerCalls,2);
  assert.notEqual(ledger.rows[0].p_event.encounter_id,null);
});
