import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDiverse } from '../../core/fixtures/diverse/load.mjs';
import { evaluateSections, evaluateDiarization, runBaseline, locateSpeaker, goldSentenceSpeakers } from '../../core/eval/diverse-eval.mjs';
import { calibrationReport } from '../../core/eval/calibration.mjs';
import { criticalNonInferiority } from '../../core/eval/critical-ni.mjs';
import { shadowReport } from '../../core/eval/shadow-report.mjs';
import { createDefaultRegistry, createRouter } from '../../core/components/index.mjs';
import { createFakeAdapters } from '../../core/components/adapters/fake.mjs';
import { loadFixtures } from './helpers.mjs';
import { devDiverse, protectedOpts } from './protected-gate.mjs';

const D = devDiverse(), T = loadFixtures();   // ordinary suite: train+validation only (the consumed split is evaluated only by the owner-gated test below)
const clean = evaluateSections(D.records, D.goldById), noisy = evaluateSections(D.records, D.goldById, { mode: 'noisy_high' }), tmpl = evaluateSections(T);
const byText = new Map(D.records.map((r) => [r.turns.map((t) => t.text).join(' '), r]));
// oracle system: echoes the gold (labels) with real supports; used to prove the harness scores a perfect system as perfect
const oracle = (turns) => {
  const r = byText.get(turns.map((t) => t.text).join(' ')), g = D.goldById.get(r.record_id), sup = (sec, key) => r.turns[g.facts.find((f) => f.section === sec && f.key === key && f.polarity === 'affirmed')?.turn ?? 0].text;
  const med = (m, sec) => ({ nome: m.nome, dose: m.dose, unidade: m.unidade, frequencia: m.frequencia ?? null, support: sup(sec, `${m.nome}|${m.dose ?? ''}|${m.unidade ?? ''}`) });
  return { medicacoes: r.labels.medicacoes.map((m) => med(m, 'medicacoes')), nao_usa: r.labels.nao_usa.map((n) => ({ nome: n, support: r.text })), alergias: r.labels.alergias.map((a) => ({ substancia: a.substancia, status: a.status, support: sup('alergias', `${a.substancia}|${a.status}`) })),
    antecedentes: r.labels.antecedentes.map((t) => ({ texto: t, support: sup('antecedentes', t) })), hda: { hda: r.labels.hda, queixa_principal: r.labels.queixa_principal, support: [] },
    exame_fisico: r.labels.exame_fisico.map((e) => ({ sinal: e.split(' ')[0], valor: e.split(' ')[1], support: sup('exame_fisico', e) })), prescricao: r.labels.prescricao.map((m) => med(m, 'prescricao')), exames_solicitados: r.labels.exames_solicitados.map((e) => ({ nome: e, support: sup('exames_solicitados', e) })) };
};

test('calibration of the harness: an oracle system is perfect (F1 1, zero omission/polarity/hallucination/attribution errors)', () => {
  const o = evaluateSections(D.records, D.goldById, { system: oracle });
  for (const s of ['medicacoes', 'nao_usa', 'alergias', 'antecedentes', 'exame_fisico', 'prescricao', 'exames_solicitados']) assert.equal(o.sections[s].f1, 1, s);
  assert.deepEqual([o.errors.omissions, o.errors.polarity_errors, o.errors.hallucinations_unsupported_by_source, o.errors.attribute_errors, o.errors.other_false_positives, o.errors.speaker_attribution.errors], [0, 0, 0, 0, 0, 0]);
  assert.ok(o.errors.speaker_attribution.checked > 500); assert.equal(o.sections.hda.token_f1_mean, 1); assert.equal(o.sections.queixa_principal.accuracy, 1);
});
test('BASELINE SCORES DROP: rule-based baseline is ~perfect on template fixtures and far worse on the diverse set', () => {
  for (const s of ['medicacoes', 'nao_usa', 'alergias', 'antecedentes', 'exame_fisico', 'prescricao', 'exames_solicitados']) assert.ok(tmpl.sections[s].f1 >= 0.95, `template ${s} ${tmpl.sections[s].f1}`);
  assert.ok(tmpl.micro_all_sections.f1 >= 0.97); assert.ok(clean.micro_all_sections.f1 <= 0.6, `diverse micro ${clean.micro_all_sections.f1}`);
  assert.ok(clean.micro_all_sections.f1 < tmpl.micro_all_sections.f1 - 0.4);
  for (const s of ['medicacoes', 'alergias', 'antecedentes', 'exame_fisico', 'prescricao', 'exames_solicitados']) assert.ok(clean.sections[s].f1 < tmpl.sections[s].f1 - 0.2, `${s} drop`);
  assert.ok(clean.sections.hda.duration_accuracy < 0.1 && tmpl.sections.hda.duration_accuracy === 1);
  assert.ok(noisy.micro_all_sections.f1 <= clean.micro_all_sections.f1 + 0.01, 'ASR noise cannot help');
  for (const s of ['medicacoes', 'alergias', 'exame_fisico']) { const x = clean.sections[s]; assert.ok(x.f1_ci.lo <= x.f1 && x.f1 <= x.f1_ci.hi, `CI contains point ${s}`); assert.ok(x.f1_ci.hi - x.f1_ci.lo > 0); }
});
test('detectors: omission counts every missing gold fact; empty system has recall 0', () => {
  const empty = evaluateSections(D.records, D.goldById, { system: () => ({ medicacoes: [], nao_usa: [], alergias: [], antecedentes: [], hda: { hda: '', queixa_principal: '', support: [] }, exame_fisico: [], prescricao: [], exames_solicitados: [] }) });
  const goldCount = D.records.reduce((s, r) => s + r.labels.medicacoes.length + r.labels.nao_usa.length + r.labels.alergias.length + r.labels.antecedentes.length + r.labels.exame_fisico.length + r.labels.prescricao.length + r.labels.exames_solicitados.length, 0);
  assert.equal(empty.errors.omissions, goldCount); assert.equal(empty.sections.medicacoes.recall, 0); assert.equal(empty.errors.hallucinations_unsupported_by_source, 0);
});
test('detectors: hallucination = extracted fact unsupported by the source text', () => {
  const sys = (turns) => { const o = oracle(turns); o.medicacoes.push({ nome: 'captopril', dose: '999', unidade: 'mg', frequencia: null, support: 'Tomo captopril 999 mg, todo dia.' }); return o; };
  const r = evaluateSections(D.records, D.goldById, { system: sys });
  assert.equal(r.errors.hallucinations_unsupported_by_source, D.records.length); assert.equal(r.errors.polarity_errors, 0); assert.equal(r.sections.medicacoes.precision < 1, true);
  // same extra fact but with a real supporting sentence is a plain false positive, not a hallucination
  const sys2 = (turns) => { const o = oracle(turns), r0 = byText.get(turns.map((t) => t.text).join(' ')); o.medicacoes.push({ nome: 'captopril', dose: '999', unidade: 'mg', frequencia: null, support: r0.turns[0].text }); return o; };
  assert.equal(evaluateSections(D.records.slice(0, 20), D.goldById, { system: sys2 }).errors.hallucinations_unsupported_by_source, 20);
});
test('detectors: polarity errors (negated/hedged/third-party facts asserted as patient facts; allergy status flips)', () => {
  const asNeg = (turns) => { const o = oracle(turns), r = byText.get(turns.map((t) => t.text).join(' ')); for (const n of r.labels.nao_usa) o.medicacoes.push({ nome: n, dose: null, unidade: null, frequencia: null, support: r.text }); return o; };
  const a = evaluateSections(D.records, D.goldById, { system: asNeg }); const withNeg = D.records.filter((r) => r.labels.nao_usa.length).length;
  assert.ok(withNeg > 50); assert.equal(a.errors.polarity_errors, D.records.reduce((s, r) => s + r.labels.nao_usa.length, 0));
  const flip = (turns) => { const o = oracle(turns); o.alergias = o.alergias.map((x) => ({ ...x, status: x.status === 'presente' ? 'negada' : 'presente' })); return o; };
  const f = evaluateSections(D.records, D.goldById, { system: flip }); assert.ok(f.errors.polarity_errors >= D.records.filter((r) => r.labels.alergias.length).length * 0.9); assert.equal(f.sections.alergias.f1, 0);
  const hedge = (turns) => { const o = oracle(turns), r = byText.get(turns.map((t) => t.text).join(' ')), g = D.goldById.get(r.record_id); for (const h of g.facts.filter((x) => x.section === 'medicacoes' && x.polarity === 'hedged')) o.medicacoes.push({ nome: h.key.split('|')[0], dose: null, unidade: null, frequencia: null, support: r.turns[h.turn].text }); return o; };
  assert.ok(evaluateSections(D.records, D.goldById, { system: hedge }).errors.polarity_errors >= D.gold.filter((g) => g.facts.some((x) => x.section === 'medicacoes' && x.polarity === 'hedged')).length);
  assert.ok(clean.errors.polarity_errors > 50, `baseline polarity errors ${clean.errors.polarity_errors}`); // e.g. "nao tenho diabetes" read as "tenho diabetes"
  assert.ok(tmpl.errors.polarity_errors === 0);
});
test('detectors: speaker attribution (end-to-end through a diarizer) and the multi-speaker structure metrics', () => {
  const byJoin = new Map(D.records.map((r) => [r.text, r])), orig = ({ text }) => ({ turns: byJoin.get(text).turns });
  const swapped = ({ text }) => ({ turns: byJoin.get(text).turns.map((t) => ({ ...t, speaker: t.speaker === 'medico' ? 'paciente' : t.speaker === 'paciente' ? 'medico' : t.speaker })) });
  const ok = evaluateSections(D.records, D.goldById, { diarize: orig }), bad = evaluateSections(D.records, D.goldById, { diarize: swapped }), real = evaluateSections(D.records, D.goldById, { diarize: createFakeAdapters().find((a) => a.component === 'diarization').run });
  assert.equal(ok.errors.speaker_attribution.errors, 0); assert.ok(bad.errors.speaker_attribution.error_rate > 0.5); assert.ok(real.errors.speaker_attribution.errors > 100 && real.errors.speaker_attribution.error_rate < bad.errors.speaker_attribution.error_rate);
  assert.equal(clean.errors.speaker_attribution.errors, 0, 'extractive baseline with gold turns cannot misattribute: errors come from diarization');
  assert.equal(locateSpeaker(D.records[0].turns, D.records[0].turns[2].text), D.records[0].turns[2].speaker); assert.equal(locateSpeaker(D.records[0].turns, 'texto que nao existe'), null);
  const gt = goldSentenceSpeakers([{ speaker: 'medico', text: 'Oi. Tudo bem?' }, { speaker: 'paciente', text: 'Sim.' }]); assert.deepEqual(gt.map((x) => x.speaker), ['medico', 'medico', 'paciente']);
  const orc = evaluateDiarization(D.records, ({ text }) => ({ turns: byJoin.get(text).turns })), fake = evaluateDiarization(D.records), fakeT = evaluateDiarization(T);
  assert.equal(orc.sentence_speaker_accuracy, 1); assert.equal(orc.speaker_count_recovery, 1);
  assert.equal(fake.per_role_recall.acompanhante, 0); assert.equal(fake.per_role_recall.enfermeiro, 0); assert.ok(fake.speaker_count_recovery < 0.7 && fakeT.speaker_count_recovery === 1); assert.ok(fake.sentence_speaker_accuracy < fakeT.sentence_speaker_accuracy - 0.2);
  assert.ok(fake.top_confusions.length > 0);
});
test('calibration: structural confidence of the baseline is well-calibrated on templates and badly calibrated on diverse data', () => {
  const ct = calibrationReport(tmpl.calibration_points), cd = calibrationReport(clean.calibration_points);
  assert.ok(ct.n > 50 && cd.n > 300); assert.ok(cd.ece > ct.ece + 0.1, `ECE diverse ${cd.ece} vs template ${ct.ece}`); assert.ok(cd.brier > ct.brier); assert.ok(cd.accuracy < ct.accuracy);
  assert.equal(calibrationReport([]).ece, null); const perfect = calibrationReport([{ confidence: 1, correct: true }, { confidence: 0, correct: false }]); assert.equal(perfect.ece, 0); assert.equal(perfect.brier, 0);
  assert.equal(cd.bins.reduce((s, b) => s + b.n, 0), cd.n);
});
test('critical-token non-inferiority with bootstrap CI (diverse set, ASR-noise variants)', () => {
  const items = D.records.map((r) => ({ id: r.record_id, reference_text: r.text })), low = new Map(D.records.map((r) => [r.record_id, D.goldById.get(r.record_id).noisy.low.map((t) => t.text).join(' ')])), high = new Map(D.records.map((r) => [r.record_id, D.goldById.get(r.record_id).noisy.high.map((t) => t.text).join(' ')]));
  const same = criticalNonInferiority(items, (i) => low.get(i.id), (i) => low.get(i.id), { minRef: 20 });
  assert.ok(Object.values(same.categories).every((c) => c.status !== 'INFERIOR')); assert.ok(Object.values(same.categories).filter((c) => c.status === 'NON_INFERIOR').length >= 4); assert.ok(same.verdict !== 'INFERIOR');
  const worse = criticalNonInferiority(items, (i) => low.get(i.id), (i) => high.get(i.id), { minRef: 20 });
  assert.equal(worse.verdict, 'INFERIOR'); const inf = Object.entries(worse.categories).filter(([, c]) => c.status === 'INFERIOR'); assert.ok(inf.length >= 1); for (const [, c] of inf) { assert.ok(c.ci.lo < -0.02 && c.delta < 0 && c.ci.lo <= c.delta && c.delta <= c.ci.hi); }
  const dropNeg = criticalNonInferiority(items, (i) => i.reference_text, (i) => i.reference_text.replace(/\b[Nn]ão\b/g, ''), { minRef: 20 }); assert.equal(dropNeg.categories.negacao.status, 'INFERIOR'); assert.equal(dropNeg.categories.medicamento.status, 'NON_INFERIOR');
  const tiny = criticalNonInferiority(items.slice(0, 3), (i) => i.reference_text, (i) => i.reference_text); assert.equal(tiny.verdict, 'INCONCLUSIVE'); assert.ok(Object.values(tiny.categories).some((c) => c.status === 'INCONCLUSIVE'));
  assert.deepEqual(criticalNonInferiority(items, (i) => low.get(i.id), (i) => high.get(i.id), { minRef: 20 }), worse, 'deterministic');
  assert.throws(() => criticalNonInferiority([], () => '', () => ''), { code: 'NI_EMPTY' });
});
test('shadow-mode comparison report: served output is identical to the primary-only control; shadow only scored', async () => {
  const registry = createDefaultRegistry(), router = createRouter({ registry, routes: { medicacoes: { primary: 'rule_based.medicacoes', shadow: 'fake.medicacoes' }, alergias: { primary: 'rule_based.alergias', shadow: 'fake.alergias' } } });
  for (const component of ['medicacoes', 'alergias']) {
    const rep = await shadowReport({ router, registry, component, primary: `rule_based.${component}`, shadow: `fake.${component}`, records: D.records.slice(0, 60) });
    assert.equal(rep.status, 'NOT_CLINICALLY_VALIDATED'); assert.match(rep.banner, /SYNTHETIC/); assert.equal(rep.invariants.served_output_unaltered, true); assert.equal(rep.invariants.provenance_complete, true);
    assert.equal(rep.records, 60); assert.equal(rep.agreement.identical + rep.agreement.differing + rep.agreement.shadow_failed, 60); assert.ok(rep.agreement.differing > 0, 'naive shadow must differ'); assert.ok(rep.primary.f1 !== null && rep.shadow.f1 !== null); assert.match(rep.report_digest, /^[0-9a-f]{64}$/);
  }
  assert.ok(router.shadowLog.length >= 120);
  await assert.rejects(shadowReport({ router, registry, component: 'hda', primary: 'x', shadow: 'y', records: [] }));
});
test('runBaseline output shape matches the adapter outputs', () => {
  const o = runBaseline(D.records[0].turns); assert.deepEqual(Object.keys(o).sort(), ['alergias', 'antecedentes', 'exame_fisico', 'exames_solicitados', 'hda', 'medicacoes', 'nao_usa', 'prescricao']);
  assert.throws(() => evaluateSections(D.records.slice(0, 2), null, { mode: 'noisy_high' }), /noisy turns/);
});
test('eval-diverse CLI report: reproducible, banner, numbers consistent with the module results [OWNER-GATED: evaluates the consumed frozen split]', protectedOpts, async () => {
  const DA = loadDiverse(), clean = evaluateSections(DA.records, DA.goldById), tmpl = evaluateSections(T);
  const { runEval } = await import('../../core/cli/eval-diverse.mjs'), a = runEval(), b = runEval();
  assert.deepEqual(a, b); assert.match(a.banner, /SYNTHETIC/); assert.equal(a.status, 'NOT_CLINICALLY_VALIDATED'); assert.equal(a.data.template_records, 48); assert.equal(a.data.diverse_records, 320); assert.equal(a.data.test_records, 71);
  assert.equal(a.baseline.diverse_clean.micro_f1, clean.micro_all_sections.f1); assert.equal(a.baseline.template_clean.micro_f1, tmpl.micro_all_sections.f1); assert.ok(a.baseline.template_clean.micro_f1 - a.baseline.diverse_clean.micro_f1 > 0.4);
  assert.equal(a.scorecard_on_frozen_test.summary.READY_FOR_PILOT_REVIEW, 0); assert.equal(a.scorecard_on_frozen_test.summary.NOT_READY, 11); assert.ok(a.diversity.gain.distinct_skeletons > 5);
});
