import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPONENT_IDS, createRegistry, createDefaultRegistry, createRouter, checkAdapterContract, contractCases, createFakeAdapters, createRuleBasedAdapters, createApiChatgptAdapter, buildRequest, parseResponse, validateOutput, deepDiff } from '../../core/components/index.mjs';
import { extractMedicacoes, extractAlergias } from '../../core/components/extractors.mjs';
import { evaluateExtraction } from '../../core/eval/harness.mjs';
import { loadFixtures } from './helpers.mjs';

const reg = createDefaultRegistry();
test('registry holds fakes for all 11 components + rule-based baselines + api stubs', () => {
  assert.equal(COMPONENT_IDS.length, 11);
  for (const c of COMPONENT_IDS) assert.ok(reg.list(c).length >= 2, c);
  assert.deepEqual(reg.list('medicacoes').map((a) => a.id), ['api_chatgpt.medicacoes', 'fake.medicacoes', 'rule_based.medicacoes']);
  assert.ok(reg.list('medicacoes').find((a) => a.id === 'rule_based.medicacoes').kind === 'rule_based_baseline');
});
test('contract suite: every non-API adapter passes', async () => {
  for (const a of reg.list().filter((x) => x.kind !== 'api_chatgpt')) { const r = await checkAdapterContract(a); assert.deepEqual(r.failures, [], a.id); assert.equal(r.ok, true, a.id); }
});
test('contract suite: api_chatgpt stub throws without an injected client; passes with an injected fake client', async () => {
  for (const c of COMPONENT_IDS) {
    const stub = createApiChatgptAdapter(c);
    await assert.rejects(stub.run(contractCases(c)[0].input), { code: 'API_CLIENT_NOT_INJECTED' });
    const r = await checkAdapterContract(stub); assert.equal(r.ok, false); assert.ok(r.failures.some((f) => f.includes('API_CLIENT_NOT_INJECTED')));
  }
  const fakes = new Map(createFakeAdapters().map((a) => [a.component, a]));
  const seen = [];
  const client = { model: 'injected-test-model', complete: async (req) => { seen.push(req); const component = req.messages[0].content.match(/componente (\w+)/)[1]; return { content: JSON.stringify(await fakes.get(component).run(JSON.parse(req.messages[1].content))) }; } };
  for (const c of COMPONENT_IDS) { const a = createApiChatgptAdapter(c, { client }); assert.equal(a.model, 'injected-test-model'); const r = await checkAdapterContract(a); assert.deepEqual(r.failures, [], c); }
  assert.ok(seen.length > 20 && seen.every((r) => r.temperature === 0 && r.messages.length === 2));
});
test('api_chatgpt mapping: PII blocks the request, bad responses are rejected, no network primitives', () => {
  assert.throws(() => buildRequest('diarization', { text: 'meu CPF é 123.456.789-09' }), { code: 'PII_BLOCKED_EXTERNAL' });
  assert.throws(() => buildRequest('diarization', { text: '' }), { code: 'INVALID_INPUT' });
  assert.throws(() => buildRequest('nope', {}), { code: 'UNKNOWN_COMPONENT' });
  assert.throws(() => parseResponse('alergias', { content: 'not json' }), { code: 'API_RESPONSE_NOT_JSON' });
  assert.throws(() => parseResponse('alergias', { content: '{"items":[],"extra":1}' }), { code: 'API_RESPONSE_INVALID' });
  assert.deepEqual(parseResponse('alergias', { content: '{"items":[]}' }), { items: [] });
  const req = buildRequest('diarization', { text: 'Tudo bem?' }, { model: 'm' }); assert.equal(req.model, 'm');
});
test('registry rejects adapters without complete provenance, bad ids/kinds, duplicates', () => {
  const ok = createFakeAdapters()[0], r = createRegistry();
  for (const [patch, re] of [[{ model_version: 'unreported' }, /PROVENANCE_PROVENANCE_UNREPORTED/], [{ provider: '' }, /PROVENANCE/], [{ model: undefined }, /PROVENANCE_MISSING_FIELD/], [{ pipeline_version: 'unknown' }, /UNREPORTED/],
    [{ component: 'cardiologia' }, /COMPONENT_UNKNOWN/], [{ kind: 'magic' }, /KIND_UNKNOWN/], [{ run: null }, /RUN_MISSING/], [{ id: 'X' }, /ID_INVALID/]]) assert.throws(() => r.register({ ...ok, ...patch }), (e) => e.code === 'ADAPTER_REJECTED' && re.test(e.message));
  r.register(ok); assert.throws(() => r.register(ok), { code: 'ADAPTER_DUPLICATE' }); assert.throws(() => r.get('nope'), { code: 'ADAPTER_NOT_FOUND' });
  assert.throws(() => r.register(null), { code: 'ADAPTER_REJECTED' });
});
test('contract suite detects bad adapters (non-deterministic, mutating, invalid output, provenance forging)', async () => {
  const base = createFakeAdapters().find((a) => a.component === 'hda');
  let n = 0;
  assert.ok((await checkAdapterContract({ ...base, run: () => ({ hda: String(n++), queixa_principal: 'x', support: [] }) })).failures.some((f) => f.includes('NOT_DETERMINISTIC')));
  assert.ok((await checkAdapterContract({ ...base, run: () => ({ hda: 'a' }) })).failures.some((f) => f.includes('OUTPUT_INVALID')));
  assert.ok((await checkAdapterContract({ ...base, run: (i) => { i.turns[0].text = 'x'; return { hda: '', queixa_principal: '', support: [] }; } })).failures.some((f) => f.includes('THREW') || f.includes('INPUT_MUTATED')));
  assert.ok((await checkAdapterContract({ ...base, run: () => ({ hda: '', queixa_principal: '', support: [], provenance: {} }) })).failures.length > 0);
  assert.ok((await checkAdapterContract({ ...base, run: () => ({ hda: '', queixa_principal: '', support: [] }) })).failures.includes('INVALID_INPUT_ACCEPTED'));
});

const cfg = (routes) => createRouter({ registry: reg, routes });
const input = contractCases('medicacoes')[0].input;
test('router: provider selection and mandatory provenance stamping', async () => {
  const a = await cfg({ medicacoes: { primary: 'rule_based.medicacoes' } }).run('medicacoes', input), b = await cfg({ medicacoes: { primary: 'fake.medicacoes' } }).run('medicacoes', input);
  assert.equal(a.route.used, 'rule_based.medicacoes'); assert.equal(b.route.used, 'fake.medicacoes');
  for (const k of ['provider', 'model', 'model_version', 'pipeline_version']) assert.ok(typeof a.provenance[k] === 'string' && a.provenance[k].length > 0);
  assert.equal(a.provenance.adapter_kind, 'rule_based_baseline'); assert.equal(a.provenance.adapter_id, 'rule_based.medicacoes');
  assert.notDeepEqual(a.output, b.output, 'naive fake and rule-based baseline differ on distractors');
  assert.deepEqual(a.output.items.map((i) => i.nome), ['losartana']); assert.deepEqual(a.output.negados.map((i) => i.nome), ['omeprazol']);
});
test('router: fallback chain on error and on invalid output; exhausted chain throws with attempts', async () => {
  const bad = { ...createFakeAdapters().find((x) => x.component === 'medicacoes'), id: 'bad.invalid', run: () => ({ items: 'x' }) };
  const boom = { ...bad, id: 'bad.throws', run: () => { throw Object.assign(new Error('x'), { code: 'BOOM' }); } };
  const r = createDefaultRegistry().register(bad).register(boom);
  const router = createRouter({ registry: r, routes: { medicacoes: { primary: 'api_chatgpt.medicacoes', fallbacks: ['bad.invalid', 'bad.throws', 'rule_based.medicacoes'] } } });
  const out = await router.run('medicacoes', input);
  assert.deepEqual(out.route.attempts.map((a) => `${a.adapter_id}:${a.status}`), ['api_chatgpt.medicacoes:error', 'bad.invalid:invalid_output', 'bad.throws:error', 'rule_based.medicacoes:ok']);
  assert.equal(out.route.attempts[0].code, 'API_CLIENT_NOT_INJECTED'); assert.equal(out.provenance.adapter_id, 'rule_based.medicacoes');
  const dead = createRouter({ registry: r, routes: { medicacoes: { primary: 'bad.throws', fallbacks: ['bad.invalid'] } } });
  await assert.rejects(dead.run('medicacoes', input), (e) => e.code === 'ALL_ADAPTERS_FAILED' && e.details.attempts.length === 2);
});
test('router: shadow-compare records diffs and NEVER affects output, even if shadow fails or tries to mutate', async () => {
  const solo = await cfg({ medicacoes: { primary: 'rule_based.medicacoes' } }).run('medicacoes', input);
  const sh = cfg({ medicacoes: { primary: 'rule_based.medicacoes', shadow: 'fake.medicacoes' } }), withShadow = await sh.run('medicacoes', input);
  assert.deepEqual(withShadow.output, solo.output); assert.deepEqual(withShadow.provenance, solo.provenance);
  assert.equal(withShadow.shadow.adapter_id, 'fake.medicacoes'); assert.equal(withShadow.shadow.status, 'ok'); assert.equal(withShadow.shadow.identical, false);
  assert.ok(withShadow.shadow.diff.some((d) => d.path.startsWith('$.items')) || withShadow.shadow.diff.some((d) => d.path.startsWith('$.negados')));
  assert.equal(sh.shadowLog.length, 1); assert.equal(sh.shadowLog[0].primary, 'rule_based.medicacoes');
  const evil = { ...createFakeAdapters().find((x) => x.component === 'medicacoes'), id: 'shadow.evil', run: (i) => { i.turns[0].text = 'HACK'; return { items: [], negados: [] }; } };
  const boom = { ...evil, id: 'shadow.boom', run: () => { throw new Error('shadow exploded'); } };
  const r = createDefaultRegistry().register(evil).register(boom);
  for (const id of ['shadow.evil', 'shadow.boom']) {
    const res = await createRouter({ registry: r, routes: { medicacoes: { primary: 'rule_based.medicacoes', shadow: id } } }).run('medicacoes', input);
    assert.deepEqual(res.output, solo.output, id); assert.ok(['error', 'ok'].includes(res.shadow.status));
  }
  assert.equal(input.turns[0].text, contractCases('medicacoes')[0].input.turns[0].text, 'caller input untouched');
  const same = await cfg({ medicacoes: { primary: 'rule_based.medicacoes', shadow: 'rule_based.medicacoes' } }).run('medicacoes', input); assert.equal(same.shadow, null, 'a shadow equal to the primary is skipped');
  const ident = await cfg({ alergias: { primary: 'rule_based.alergias', shadow: 'rule_based.alergias' } }).run('alergias', contractCases('alergias')[0].input); assert.equal(ident.shadow, null);
  assert.deepEqual(deepDiff({ a: [1, 2] }, { a: [1, 3] }), [{ path: '$.a.1', a: 2, b: 3 }]);
});
test('router: route validation and input validation', async () => {
  assert.throws(() => cfg({ medicacoes: { primary: 'fake.alergias' } }), { code: 'ROUTE_INVALID' });
  assert.throws(() => cfg({ medicacoes: { primary: 'nope' } }), { code: 'ADAPTER_NOT_FOUND' });
  assert.throws(() => cfg({ astrologia: { primary: 'fake.hda' } }), { code: 'ROUTE_INVALID' });
  const r = cfg({ medicacoes: { primary: 'rule_based.medicacoes' } });
  await assert.rejects(r.run('medicacoes', { turns: [] }), { code: 'INVALID_INPUT' });
  await assert.rejects(r.run('medicacoes', { turns: input.turns, extra: 1 }), { code: 'INVALID_INPUT' });
  await assert.rejects(r.run('alergias', input), { code: 'NO_ROUTE' });
});
test('adapter outputs cannot carry provenance (schemas reject it), router stamps all components end to end', async () => {
  assert.equal(validateOutput('hda', { hda: '', queixa_principal: '', support: [], provenance: {} }).ok, false);
  const routes = Object.fromEntries(COMPONENT_IDS.map((c) => [c, { primary: reg.list(c).find((a) => a.kind !== 'api_chatgpt').id }])), router = createRouter({ registry: reg, routes });
  for (const c of COMPONENT_IDS) { const res = await router.run(c, contractCases(c)[0].input); assert.equal(res.provenance.component, c); assert.equal(validateOutput(c, res.output).ok, true); }
});

test('rule_based_baseline vs naive fake on fixtures: honest, measured (synthetic, template-tuned)', async () => {
  const fx = loadFixtures();
  const rb = await evaluateExtraction(fx, (r) => ({ medicacoes: extractMedicacoes(r.turns).items, alergias: extractAlergias(r.turns) }));
  const naive = await evaluateExtraction(fx, async (r) => ({ medicacoes: (await reg.get('fake.medicacoes').run({ turns: r.turns })).items, alergias: (await reg.get('fake.alergias').run({ turns: r.turns })).items }));
  assert.deepEqual(rb.unsupported_facts, [], 'every extracted fact is supported by the source text');
  assert.ok(rb.medicacoes.recall >= 0.95 && rb.medicacoes.precision >= 0.95, JSON.stringify(rb.medicacoes));
  assert.ok(rb.alergias.recall >= 0.95 && rb.alergias.precision >= 0.95, JSON.stringify(rb.alergias));
  assert.ok(naive.medicacoes.fp > rb.medicacoes.fp, 'naive fake leaks distractor drugs (hallucinated current meds)');
  assert.ok(naive.polarity_errors.length > 0 && rb.polarity_errors.length === 0, 'naive fake flips allergy polarity');
});
