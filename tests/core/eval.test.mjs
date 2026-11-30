import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { editDistance, wer, cer, criticalScores, aggregateCritical, multisetMatched } from '../../core/eval/metrics.mjs';
import { isSupported, compareFacts, medKey, allergyKey } from '../../core/eval/fidelity.mjs';
import { bootstrapCI, decideNonInferiority } from '../../core/eval/stats.mjs';
import { evaluateAsr, compareSystems, compareApiVsCore } from '../../core/eval/harness.mjs';
import { renderMarkdown, renderJson, writeReport, assertBanner } from '../../core/eval/report.mjs';
import { extractCritical, tokenize } from '../../core/lexicon/critical.mjs';
import { createFakeAdapters } from '../../core/components/index.mjs';
import { loadFixtures } from './helpers.mjs';

const BANNER = 'SYNTHETIC — NOT CLINICALLY VALIDATED';
test('WER/CER: known values, normalization, empty cases', () => {
  assert.equal(editDistance(['a', 'b', 'c'], ['a', 'c']), 1); assert.equal(editDistance('kitten', 'sitting'), 3); assert.equal(editDistance([], ['x']), 1);
  assert.deepEqual(wer('tomo losartana 50 mg', 'tomo losartana 50 mg'), { errors: 0, ref_len: 4, rate: 0 });
  assert.equal(wer('tomo losartana 50 mg', 'tomo dipirona 50 mg').rate, 0.25);
  assert.equal(wer('Tomo LOSARTANA, 50 mg.', 'tomo losartana 50 mg').errors, 0, 'case/punctuation-insensitive');
  assert.equal(wer('', '').rate, 0); assert.equal(wer('', 'x').rate, 1); assert.equal(wer('a b', '').rate, 1);
  assert.equal(cer('abc', 'abd').errors, 1); assert.ok(Math.abs(cer('abc', 'abd').rate - 1 / 3) < 1e-9);
  assert.equal(wer('tosse há 3 dias', 'tosse ha 3 dias').errors, 0, 'accents normalized');
});
test('critical tokens: categories, dose pairing, decimals, negation', () => {
  const e = extractCritical('Não tomo losartana 50 mg, tenho alergia a dipirona. Pressão 130 por 80, temperatura 37,8. Peço hemograma e raio x.');
  assert.deepEqual(e.medicamento, ['losartana', 'dipirona']); assert.deepEqual(e.dose, ['50 mg']); assert.deepEqual(e.unidade, ['mg']); assert.deepEqual(e.negacao, ['nao']);
  assert.deepEqual(e.numero, ['130', '80', '37,8']); assert.deepEqual(e.exame, ['hemograma', 'raio']); assert.deepEqual(e.alergia, ['alergia']);
  assert.deepEqual(tokenize('37,8 e 130/80'), ['37,8', 'e', '130', '80']);
});
test('critical scores: recall/precision per category, multiset semantics, aggregation', () => {
  assert.equal(multisetMatched(['a', 'a', 'b'], ['a', 'b', 'b']), 2);
  const s = criticalScores('tomo losartana 50 mg e dipirona 500 mg. nao tenho alergia', 'tomo losartana 5 mg e metformina 500 mg. tenho alergia');
  assert.deepEqual([s.medicamento.ref, s.medicamento.hyp, s.medicamento.matched, s.medicamento.recall, s.medicamento.precision], [2, 2, 1, 0.5, 0.5]);
  assert.equal(s.dose.matched, 1); assert.equal(s.negacao.matched, 0); assert.equal(s.negacao.recall, 0); assert.equal(s.negacao.precision, null); assert.equal(s.alergia.recall, 1); assert.equal(s.exame.recall, null);
  const agg = aggregateCritical([s, s]); assert.equal(agg.medicamento.ref, 4); assert.equal(agg.medicamento.matched, 2);
});
test('fidelity: support check, omission / hallucination / unsupported / polarity', () => {
  const src = 'Tomo losartana 50 mg, uma vez ao dia. Não sou alérgico a dipirona.';
  assert.equal(isSupported({ nome: 'losartana', dose: '50', unidade: 'mg', support: 'Tomo losartana 50 mg, uma vez ao dia.' }, src), true);
  assert.equal(isSupported({ nome: 'losartana', dose: '500', unidade: 'mg', support: 'Tomo losartana 50 mg, uma vez ao dia.' }, src), false, 'dose not in support');
  assert.equal(isSupported({ nome: 'metformina', support: 'Tomo metformina 850 mg' }, src), false, 'support not in source');
  assert.equal(isSupported({ nome: 'losartana' }, src), false, 'no support => unsupported');
  assert.equal(isSupported({ nome: 'losartana', support: '   ' }, src), false);
  const truth = [{ nome: 'losartana', dose: '50', unidade: 'mg' }, { nome: 'metformina', dose: '850', unidade: 'mg' }], ext = [{ nome: 'losartana', dose: '50', unidade: 'mg', support: 'Tomo losartana 50 mg, uma vez ao dia.' }, { nome: 'dipirona', dose: null, unidade: null, support: 'inventado' }];
  const r = compareFacts({ truth, extracted: ext, key: medKey, source: src });
  assert.deepEqual([r.tp, r.omissions, r.hallucinations, r.unsupported], [1, ['metformina|850|mg'], ['dipirona||'], ['dipirona||']]); assert.equal(r.precision, 0.5); assert.equal(r.recall, 0.5); assert.equal(r.f1, 0.5);
  const al = compareFacts({ truth: [{ substancia: 'dipirona', status: 'negada' }], extracted: [{ substancia: 'dipirona', status: 'presente', support: 'x' }], key: allergyKey, polarityKey: (a) => a.substancia, status: (a) => a.status });
  assert.deepEqual(al.polarity_errors, ['dipirona']); assert.equal(al.tp, 0);
  assert.equal(compareFacts({ truth: [], extracted: [], key: medKey }).recall, null);
});
test('bootstrap: fixed seed => identical CI; different seed differs; CI brackets the point estimate', () => {
  const v = Array.from({ length: 40 }, (_, i) => (i * 37) % 11), stat = (idx) => idx.reduce((s, i) => s + v[i], 0) / idx.length;
  const a = bootstrapCI(40, stat, { seed: 's', iterations: 500 }), b = bootstrapCI(40, stat, { seed: 's', iterations: 500 }), c = bootstrapCI(40, stat, { seed: 't', iterations: 500 });
  assert.deepEqual(a, b); assert.notDeepEqual([a.lo, a.hi], [c.lo, c.hi]); assert.ok(a.lo <= a.point && a.point <= a.hi); assert.ok(a.hi > a.lo);
  assert.throws(() => bootstrapCI(0, stat), { code: 'BOOTSTRAP_EMPTY' });
});

const items = () => loadFixtures().map((r) => ({ id: r.record_id, reference_text: r.text }));
const asr = (profile) => { const a = createFakeAdapters().find((x) => x.component === 'transcription'); return (it) => a.run({ audio_ref: 'synthetic://' + it.id, language: 'pt-BR', synthetic_reference_text: it.reference_text, profile }).text; };
test('non-inferiority rule: equal systems pass; WER margin and critical net loss each fail independently', async () => {
  const base = await evaluateAsr(items(), asr('noisy_noncritical')), same = await evaluateAsr(items(), asr('noisy_noncritical')), perfect = await evaluateAsr(items(), asr('perfect')), crit = await evaluateAsr(items(), asr('noisy_critical'));
  const d0 = decideNonInferiority(base.per_item, same.per_item, { iterations: 200 }); assert.equal(d0.decision, 'NON_INFERIOR'); assert.equal(d0.delta_wer_pp.point, 0); assert.deepEqual(d0.reasons, []);
  const d1 = decideNonInferiority(base.per_item, perfect.per_item, { iterations: 200 }); assert.equal(d1.decision, 'NON_INFERIOR'); assert.ok(d1.delta_wer_pp.point < 0);
  const d2 = decideNonInferiority(perfect.per_item, crit.per_item, { iterations: 200 }); assert.equal(d2.decision, 'NOT_NON_INFERIOR');
  assert.ok(d2.reasons.some((r) => r.startsWith('CRITICAL_NET_LOSS:medicamento')) && d2.reasons.some((r) => r.startsWith('CRITICAL_NET_LOSS:negacao')));
  // WER over margin but no critical loss: degrade a non-critical word everywhere
  const worse = base.per_item.map((p) => ({ ...p, wer: { ...p.wer, errors: p.wer.errors + Math.ceil(p.wer.ref_len * 0.05) } }));
  const d3 = decideNonInferiority(base.per_item, worse, { iterations: 200 }); assert.equal(d3.decision, 'NOT_NON_INFERIOR'); assert.ok(d3.reasons.every((r) => r.startsWith('WER_INCREASE_EXCEEDS_MARGIN')));
  const slight = base.per_item.map((p, i) => (i === 0 ? { ...p, wer: { ...p.wer, errors: p.wer.errors + 1 } } : p)); assert.equal(decideNonInferiority(base.per_item, slight, { iterations: 200 }).decision, 'NON_INFERIOR', '<=1.0pp passes');
  assert.equal(decideNonInferiority(base.per_item, worse, { iterations: 200, marginPp: 50 }).decision, 'NON_INFERIOR', 'margin is a parameter');
  assert.throws(() => decideNonInferiority(base.per_item, base.per_item.slice(1)), { code: 'PAIRING_MISMATCH' });
  assert.throws(() => decideNonInferiority(base.per_item, [...base.per_item].reverse()), { code: 'PAIRING_MISMATCH' });
  assert.throws(() => decideNonInferiority([], []), { code: 'PAIRING_MISMATCH' });
  assert.ok(d1.warnings.every((w) => typeof w === 'string'));
});
test('a net gain elsewhere cannot hide a critical-token loss (per-category rule)', async () => {
  const base = await evaluateAsr(items(), asr('perfect'));
  const cand = base.per_item.map((p, i) => { const c = structuredClone(p); if (i === 0) { c.critical.negacao.matched = Math.max(0, c.critical.negacao.matched - 1); c.critical.numero.matched += 5; } return c; });
  const d = decideNonInferiority(base.per_item, cand, { iterations: 100 });
  assert.equal(d.decision, 'NOT_NON_INFERIOR'); assert.ok(d.reasons.some((r) => r.startsWith('CRITICAL_NET_LOSS:negacao')));
});
test('API-vs-Core report: mandatory banner, deterministic JSON, markdown content, writer safety', async () => {
  const mk = (name, profile) => ({ name, transcribe: asr(profile) });
  const rep = await compareApiVsCore({ items: items(), api: mk('api-sim', 'noisy_noncritical'), core: mk('core-sim', 'perfect'), seed: 'fixed', iterations: 200 });
  const rep2 = await compareApiVsCore({ items: items(), api: mk('api-sim', 'noisy_noncritical'), core: mk('core-sim', 'perfect'), seed: 'fixed', iterations: 200 });
  assert.equal(renderJson(rep), renderJson(rep2), 'reproducible'); assert.equal(rep.banner, BANNER); assert.equal(rep.decision.decision, 'NON_INFERIOR'); assert.equal(rep.dataset.items, 48);
  const md = renderMarkdown(rep); assert.ok(md.startsWith(`# **${BANNER}**`)); assert.ok(md.trimEnd().endsWith(`**${BANNER}**`)); assert.match(md, /API \(api-sim\) vs Core \(core-sim\)/); assert.match(md, /NON_INFERIOR/); assert.match(md, /\| medicamento \|/);
  assert.throws(() => renderMarkdown({ ...rep, banner: 'validated' }), { code: 'REPORT_BANNER_MISSING' }); assert.throws(() => renderJson({}), { code: 'REPORT_BANNER_MISSING' }); assert.throws(() => assertBanner(null));
  const dir = join(mkdtempSync(join(tmpdir(), 'core-rep-')), 'r'); const p = writeReport(dir, 'api-vs-core', rep);
  assert.ok(existsSync(p.json) && existsSync(p.md)); assert.equal(JSON.parse(readFileSync(p.json, 'utf8')).banner, BANNER); assert.ok(readFileSync(p.md, 'utf8').includes(BANNER));
  assert.throws(() => writeReport('relative/dir', 'x', rep), { code: 'REPORT_DIR_MUST_BE_ABSOLUTE' }); assert.throws(() => writeReport(dir, '../escape', rep), { code: 'REPORT_NAME_INVALID' });
  const bad = await compareSystems({ items: items(), baseline: mk('a', 'perfect'), candidate: mk('b', 'noisy_critical'), seed: 'fixed', iterations: 100 });
  assert.equal(bad.decision.decision, 'NOT_NON_INFERIOR'); assert.match(renderMarkdown(bad), /CRITICAL_NET_LOSS/);
  await assert.rejects(evaluateAsr(items().slice(0, 1), () => 5), TypeError);
});
