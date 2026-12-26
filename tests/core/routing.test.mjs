import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultRegistry, createRegistry, createFakeAdapters, createApiChatgptAdapter, createManagedRouter, configProblems, apiFallbackId, COMPONENT_IDS } from '../../core/components/index.mjs';
import { loadSampleTurns } from '../../core/components/samples.mjs';
import { componentReadiness, buildScorecard, VERDICTS, THRESHOLDS, MIN_ITEMS } from '../../core/eval/readiness.mjs';
import { protectedOpts } from './protected-gate.mjs';
import { loadDiverse, DIVERSE_DIR } from '../../core/fixtures/diverse/load.mjs';
import { evaluateSections, evaluateDiarization } from '../../core/eval/diverse-eval.mjs';
import { criticalNonInferiority } from '../../core/eval/critical-ni.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const turns = loadSampleTurns(), input = { turns };
const cfg = (v, over = {}) => ({ config_version: v, components: { medicacoes: { primary: 'rule_based.medicacoes', fallbacks: ['fake.medicacoes'], shadow: null, timeout_ms: 200, failure_threshold: 2, cooldown_ms: 1000, ...over } } });
const mk = (extra = []) => { const reg = createDefaultRegistry(); for (const a of extra) reg.register(a); return reg; };
const ad = (id, run, o = {}) => ({ ...createFakeAdapters().find((a) => a.component === 'medicacoes'), id, run, ...o });
const GOOD = { items: [{ nome: 'x', dose: null, unidade: null, frequencia: null, support: 's' }], negados: [] };
const clock = () => { let t = 1000; const f = () => t; f.advance = (ms) => { t += ms; }; return f; };

test('routing config: versioned activation (strictly increasing), validation, rollback, digest stamped on results', async () => {
  const r = createManagedRouter({ registry: mk() }); await assert.rejects(r.run('medicacoes', input), { code: 'NO_ACTIVE_CONFIG' });
  const a = r.activate(cfg('1.0.0')); assert.match(a.digest, /^[0-9a-f]{64}$/);
  assert.throws(() => r.activate(cfg('1.0.0')), { code: 'CONFIG_VERSION_NOT_INCREASING' }); assert.throws(() => r.activate(cfg('0.9.0')), { code: 'CONFIG_VERSION_NOT_INCREASING' });
  assert.throws(() => r.activate({ ...cfg('1.1.0'), config_version: 'x' }), { code: 'CONFIG_REJECTED' }); assert.throws(() => r.activate(cfg('1.1.0', { primary: 'fake.alergias' })), { code: 'CONFIG_REJECTED' }); assert.throws(() => r.activate(cfg('1.1.0', { primary: 'nope.medicacoes' })), { code: 'CONFIG_REJECTED' });
  assert.throws(() => r.activate(cfg('1.1.0', { timeout_ms: -5 })), { code: 'CONFIG_REJECTED' }); assert.throws(() => r.activate(cfg('1.1.0', { shadow: 'rule_based.medicacoes' })), { code: 'CONFIG_REJECTED' }); assert.throws(() => r.activate(null), { code: 'CONFIG_REJECTED' });
  assert.equal(r.activeConfig().config_version, '1.0.0', 'rejected configs never become active');
  const res = await r.run('medicacoes', input); assert.equal(res.provenance.config_version, '1.0.0'); assert.equal(res.provenance.config_digest, a.digest);
  r.activate(cfg('1.1.0', { primary: 'fake.medicacoes', fallbacks: [] })); assert.equal((await r.run('medicacoes', input)).provenance.adapter_id, 'fake.medicacoes');
  assert.deepEqual(r.history().map((h) => h.config_version), ['1.0.0', '1.1.0']); assert.equal(r.rollback().config_version, '1.0.0'); assert.equal((await r.run('medicacoes', input)).provenance.adapter_id, 'rule_based.medicacoes'); assert.throws(() => r.rollback(), { code: 'NO_PREVIOUS_CONFIG' });
  assert.throws(() => { r.activeConfig().components.medicacoes.primary = 'x'; }, TypeError, 'active config is frozen');
  assert.ok(configProblems({ config_version: '1.0.0', components: { bogus: { primary: 'x' } } }, mk()).includes('COMPONENT_UNKNOWN:bogus'));
  const noApi = createRegistry(); for (const a of createFakeAdapters()) noApi.register(a); assert.ok(configProblems({ config_version: '1.0.0', components: { medicacoes: { primary: 'fake.medicacoes' } } }, noApi).includes('API_FALLBACK_NOT_REGISTERED:medicacoes'));
});
test('routing: per-component providers; every component can be routed independently', async () => {
  const reg = mk(), r = createManagedRouter({ registry: reg });
  r.activate({ config_version: '1.0.0', components: { medicacoes: { primary: 'rule_based.medicacoes' }, alergias: { primary: 'fake.alergias' }, hda: { primary: 'fake.hda' } } });
  assert.equal((await r.run('medicacoes', input)).provenance.provider, 'nexa-rule-based'); assert.equal((await r.run('alergias', input)).provenance.provider, 'nexa-fake'); assert.equal((await r.run('hda', input)).provenance.component, 'hda');
  await assert.rejects(r.run('diarization', { text: 'x' }), { code: 'NO_ROUTE' }); await assert.rejects(r.run('medicacoes', { turns: [] }), { code: 'INVALID_INPUT' });
});
test('routing: provenance stamping is complete and cannot be forged by an adapter; incomplete-provenance adapters never serve', async () => {
  const r = createManagedRouter({ registry: mk() }); r.activate(cfg('1.0.0'));
  const res = await r.run('medicacoes', input);
  for (const k of ['provider', 'model', 'model_version', 'pipeline_version', 'component', 'adapter_id', 'adapter_kind', 'config_version', 'config_digest']) assert.ok(res.provenance[k], k);
  const forged = ad('fake.forger', () => ({ ...GOOD, provenance: { provider: 'forged' } })); const r2 = createManagedRouter({ registry: mk([forged]) }); r2.activate(cfg('1.0.0', { primary: 'fake.forger' })); assert.equal((await r2.run('medicacoes', input)).route.attempts[0].status, 'invalid_output');
  // an adapter object whose provenance degrades AFTER registration is refused at run time (registry freezes copies, so simulate with a getter-free mutable stand-in)
  const reg = mk(), live = { ...reg.get('fake.medicacoes'), id: 'fake.degraded', model_version: 'unreported' }; const hand = { has: (i) => (i === 'fake.degraded' ? true : reg.has(i)), get: (i) => (i === 'fake.degraded' ? live : reg.get(i)) };
  const r3 = createManagedRouter({ registry: hand }); r3.activate({ config_version: '1.0.0', components: { medicacoes: { primary: 'fake.degraded', fallbacks: ['rule_based.medicacoes'] } } });
  const x = await r3.run('medicacoes', input); assert.equal(x.route.attempts[0].status, 'invalid_provenance'); assert.equal(x.provenance.adapter_id, 'rule_based.medicacoes');
});
test('routing: deterministic fallback chain ends at the current-API adapter (stub / injected client)', async () => {
  const boom = ad('fake.boom', () => { throw Object.assign(new Error('x'), { code: 'BOOM' }); }), boom2 = ad('fake.boom2', () => ({ nope: true }));
  const reg = mk([boom, boom2]), r = createManagedRouter({ registry: reg });
  r.activate({ config_version: '1.0.0', components: { medicacoes: { primary: 'fake.boom', fallbacks: ['fake.boom2'] } } });
  await assert.rejects(r.run('medicacoes', input), (e) => { assert.equal(e.code, 'ALL_ADAPTERS_FAILED'); assert.deepEqual(e.details.attempts.map((a) => [a.adapter_id, a.status]), [['fake.boom', 'error'], ['fake.boom2', 'invalid_output'], ['api_chatgpt.medicacoes', 'error']]); assert.equal(e.details.attempts[2].code, 'API_CLIENT_NOT_INJECTED'); return true; });
  // with an injected (fake) client the API adapter serves the fallback
  const client = { model: 'injected-test-model', complete: async () => ({ content: JSON.stringify(GOOD) }) }, reg2 = createDefaultRegistry(); reg2.register(boom);
  const regApi = createRegistry(); for (const a of reg2.list()) if (a.id !== 'api_chatgpt.medicacoes') regApi.register(a); regApi.register(createApiChatgptAdapter('medicacoes', { client }));
  const r2 = createManagedRouter({ registry: regApi }); r2.activate({ config_version: '1.0.0', components: { medicacoes: { primary: 'fake.boom' } } });
  const res = await r2.run('medicacoes', input); assert.equal(res.provenance.adapter_id, 'api_chatgpt.medicacoes'); assert.equal(res.provenance.model, 'injected-test-model'); assert.equal(res.route.fallback_used, true); assert.deepEqual(res.route.attempts.map((a) => a.adapter_id), ['fake.boom', 'api_chatgpt.medicacoes']);
  const again = await r2.run('medicacoes', input); assert.deepEqual(again.route.attempts, res.route.attempts, 'deterministic');
});
test('routing: timeout turns a hung adapter into a fallback', async () => {
  const hung = ad('fake.hung', () => new Promise(() => {})), r = createManagedRouter({ registry: mk([hung]) }); r.activate({ config_version: '1.0.0', components: { medicacoes: { primary: 'fake.hung', fallbacks: ['rule_based.medicacoes'], timeout_ms: 20 } } });
  const t0 = Date.now(), res = await r.run('medicacoes', input); assert.ok(Date.now() - t0 < 1000); assert.deepEqual(res.route.attempts.map((a) => [a.adapter_id, a.status]), [['fake.hung', 'timeout'], ['rule_based.medicacoes', 'ok']]); assert.equal(res.route.attempts[0].code, 'ADAPTER_TIMEOUT');
});
test('routing: circuit breaker opens after N failures, skips the adapter, half-opens after the cooldown, closes on success', async () => {
  const c = clock(); let healthy = false, calls = 0; const flaky = ad('fake.flaky', () => { calls++; if (!healthy) throw new Error('down'); return GOOD; });
  const r = createManagedRouter({ registry: mk([flaky]), clock: c }); r.activate({ config_version: '1.0.0', components: { medicacoes: { primary: 'fake.flaky', fallbacks: ['rule_based.medicacoes'], failure_threshold: 2, cooldown_ms: 1000 } } });
  await r.run('medicacoes', input); assert.equal(r.breakerState('fake.flaky').state, 'closed'); await r.run('medicacoes', input); assert.equal(r.breakerState('fake.flaky').state, 'open'); assert.equal(calls, 2);
  const skipped = await r.run('medicacoes', input); assert.equal(calls, 2, 'open breaker: adapter not called'); assert.equal(skipped.route.attempts[0].status, 'skipped_breaker_open'); assert.equal(skipped.provenance.adapter_id, 'rule_based.medicacoes');
  c.advance(999); await r.run('medicacoes', input); assert.equal(calls, 2); c.advance(2); healthy = false; await r.run('medicacoes', input); assert.equal(calls, 3, 'half-open probe'); assert.equal(r.breakerState('fake.flaky').state, 'open', 'failed probe reopens');
  c.advance(1001); healthy = true; const ok = await r.run('medicacoes', input); assert.equal(ok.provenance.adapter_id, 'fake.flaky'); assert.equal(r.breakerState('fake.flaky').state, 'closed'); assert.equal(r.breakerState('fake.flaky').failures, 0);
});
test('shadow mode never alters the served output (mutation, failure, hang, breaker, ordering)', async () => {
  const evil = ad('fake.evil', (inp) => { try { inp.turns[0].text = 'MUTATED'; } catch { /* frozen */ } return { items: [{ nome: 'z', dose: null, unidade: null, frequencia: null, support: 's' }], negados: [] }; }), crash = ad('fake.crash', () => { throw new Error('shadow down'); }), hang = ad('fake.shang', () => new Promise(() => {}));
  const reg = mk([evil, crash, hang]), control = createManagedRouter({ registry: reg }); control.activate(cfg('1.0.0')); const base = await control.run('medicacoes', input);
  for (const sh of ['fake.evil', 'fake.crash', 'fake.shang', 'fake.medicacoes']) {
    const r = createManagedRouter({ registry: reg }); r.activate(cfg('1.0.0', { shadow: sh, timeout_ms: 30 })); const snapshot = JSON.stringify(input), res = await r.run('medicacoes', input);
    assert.deepEqual(res.output, base.output, sh); assert.equal(JSON.stringify(input), snapshot, 'input untouched'); assert.equal(res.provenance.adapter_id, 'rule_based.medicacoes'); assert.equal(res.shadow.adapter_id, sh); assert.equal(r.shadowLog.length, 1);
  }
  const r = createManagedRouter({ registry: reg }); r.activate(cfg('1.0.0', { shadow: 'fake.crash', failure_threshold: 1, cooldown_ms: 99999 })); await r.run('medicacoes', input); const second = await r.run('medicacoes', input);
  assert.equal(second.shadow.status, 'skipped_breaker_open'); assert.deepEqual(second.output, base.output); assert.equal(second.shadow.identical, false);
  const same = createManagedRouter({ registry: reg }); same.activate(cfg('1.0.0', { shadow: 'fake.medicacoes', fallbacks: [] })); const sr = await same.run('medicacoes', input); assert.equal(sr.shadow.provenance.adapter_id, 'fake.medicacoes'); assert.ok(Array.isArray(sr.shadow.diff));
});
test('readiness scorecard: hard rules (never ready on synthetic-only evidence; always NOT_CLINICALLY_VALIDATED)', () => {
  const perfect = { f1: 1, f1_ci_lo: 1, recall: 1, polarity_errors: 0, hallucinations: 0, token_f1: 1, duration_accuracy: 1, sentence_speaker_accuracy: 1, speaker_count_recovery: 1, critical_ni_verdict: 'NON_INFERIOR', wer_delta_pp: 0 };
  for (const c of Object.keys(THRESHOLDS)) {
    const syn = componentReadiness(c, { kind: 'synthetic', n_items: 100000, metrics: perfect }); assert.equal(syn.verdict, 'SHADOW_ONLY', c); assert.ok(syn.reasons.includes('SYNTHETIC_ONLY_EVIDENCE')); assert.equal(syn.clinical_status, 'NOT_CLINICALLY_VALIDATED');
    const noSign = componentReadiness(c, { kind: 'real_authorized', n_items: 1000, metrics: perfect }); assert.equal(noSign.verdict, 'SHADOW_ONLY'); assert.ok(noSign.reasons.includes('NO_NAMED_CLINICAL_SIGN_OFF') && noSign.reasons.includes('NO_AUTHORIZATION_MANIFEST_DIGEST'));
    const full = componentReadiness(c, { kind: 'real_authorized', n_items: 1000, metrics: perfect, human_clinical_sign_off: 'Dra. Revisora de Teste', authorization_manifest_digest: 'a'.repeat(64) }); assert.equal(full.verdict, 'READY_FOR_PILOT_REVIEW'); assert.equal(full.clinical_status, 'NOT_CLINICALLY_VALIDATED');
    assert.equal(componentReadiness(c, { kind: 'synthetic', n_items: MIN_ITEMS.synthetic - 1, metrics: perfect }).verdict, 'NOT_READY'); assert.ok(componentReadiness(c, { kind: 'real_authorized', n_items: 10, metrics: perfect, human_clinical_sign_off: 'Dra. X Revisora', authorization_manifest_digest: 'a'.repeat(64) }).reasons.some((x) => x.startsWith('SAMPLE_TOO_SMALL')));
    assert.equal(componentReadiness(c, { kind: 'synthetic', n_items: 1000, metrics: { ...perfect, f1: 0.1, f1_ci_lo: 0, token_f1: 0, sentence_speaker_accuracy: 0, critical_ni_verdict: 'INFERIOR' } }).verdict, 'NOT_READY');
    assert.equal(componentReadiness(c, null).verdict, 'NOT_READY'); assert.equal(componentReadiness(c, { kind: 'magic', n_items: 1000, metrics: perfect }).reasons[0], 'EVIDENCE_KIND_INVALID');
  }
  for (const c of ['consultation_structuring', 'radar_clinico', 'documentacao', 'quality_evaluation']) assert.deepEqual(componentReadiness(c, { kind: 'synthetic', n_items: 9999, metrics: perfect }).reasons, ['NO_EVIDENCE'], c);
  assert.ok(!VERDICTS.includes('READY') && !VERDICTS.includes('ready')); assert.throws(() => componentReadiness('cardiologia', null));
  const m = componentReadiness('medicacoes', { kind: 'synthetic', n_items: 1000, metrics: { ...perfect, polarity_errors: 1 } }); assert.equal(m.verdict, 'NOT_READY'); assert.ok(m.reasons.includes('THRESHOLD_FAILED:polarity_errors')); assert.ok(componentReadiness('medicacoes', { kind: 'synthetic', n_items: 1000, metrics: { ...perfect, hallucinations: 2 } }).reasons.includes('THRESHOLD_FAILED:unsupported_hallucinations'));
});
test('readiness scorecard computed from REAL eval results of the baseline on the diverse test split: nothing is ready [OWNER-GATED: evaluates the consumed frozen split]', protectedOpts, () => {
  const D = loadDiverse(), M = JSON.parse(readFileSync(join(DIVERSE_DIR, 'splits-manifest.json'), 'utf8')), ids = new Set(M.splits.test);
  const test = D.records.filter((r) => ids.has(r.record_id)); assert.equal(test.length, M.frozen_test_set.count); const sections = evaluateSections(test, D.goldById), diar = evaluateDiarization(test);
  const items = test.map((r) => ({ id: r.record_id, reference_text: r.text })), low = new Map(test.map((r) => [r.record_id, D.goldById.get(r.record_id).noisy.low.map((t) => t.text).join(' ')])), ni = criticalNonInferiority(items, (i) => i.reference_text, (i) => low.get(i.id), { minRef: 20 });
  const sc = buildScorecard({ sections, diarization: diar, criticalNi: ni, werDeltaPp: 5, nItems: test.length });
  assert.ok(test.length < MIN_ITEMS.synthetic, 'the frozen test split is below the minimum evidence size'); assert.equal(sc.rows.length, COMPONENT_IDS.length); assert.deepEqual(sc.rows.map((r) => r.component), COMPONENT_IDS); assert.equal(sc.clinical_status, 'NOT_CLINICALLY_VALIDATED'); assert.match(sc.banner, /SYNTHETIC/); assert.equal(sc.summary.READY_FOR_PILOT_REVIEW, 0); assert.equal(sc.summary.NOT_READY, 11, JSON.stringify(sc.summary));
  assert.ok(sc.rows.every((r) => r.clinical_status === 'NOT_CLINICALLY_VALIDATED' && r.verdict !== 'READY_FOR_PILOT_REVIEW')); assert.match(sc.scorecard_digest, /^[0-9a-f]{64}$/);
  const med = sc.rows.find((r) => r.component === 'medicacoes'); assert.ok(med.checks.some((c) => c.name === 'f1' && !c.pass));
  // an oracle-level evidence bundle with SYNTHETIC kind still tops out at SHADOW_ONLY
  const orcl = JSON.parse(JSON.stringify(sections)); for (const s of ['medicacoes', 'alergias', 'antecedentes', 'exame_fisico']) { orcl.sections[s].f1 = 1; orcl.sections[s].recall = 1; orcl.sections[s].f1_ci = { lo: 1, hi: 1 }; } orcl.sections.hda = { token_f1_mean: 1, duration_accuracy: 1 }; orcl.errors.polarity_errors = 0; orcl.errors.hallucinations_unsupported_by_source = 0;
  const top = buildScorecard({ sections: orcl, diarization: { sentence_speaker_accuracy: 1, speaker_count_recovery: 1 }, criticalNi: { verdict: 'NON_INFERIOR' }, werDeltaPp: 0, nItems: 5000 });
  assert.equal(top.summary.READY_FOR_PILOT_REVIEW, 0); assert.equal(top.summary.SHADOW_ONLY, 7); assert.equal(top.summary.NOT_READY, 4);
});
