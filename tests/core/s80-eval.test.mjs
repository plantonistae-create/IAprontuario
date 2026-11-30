import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadDev } from '../../core/dev/dev-data.mjs';
import { runBaseline } from '../../core/eval/diverse-eval.mjs';
import { runV2 } from '../../core/components/v2/extract.mjs';
import { diarize2 } from '../../core/components/v2/diarize.mjs';
import { scoreSystem, criticalRates, pairedDelta, collectPoints } from '../../core/eval/critical-errors.mjs';
import { isSupportedLex, verifyFact, verifyOutput, spanInSource } from '../../core/components/v2/verifier.mjs';
import { fitCalibrator, applyCalibrator, coverageRisk, chooseThreshold, decide } from '../../core/components/v2/abstain.mjs';
import { generateRecord, verifyRecord, radar } from '../../core/components/v2/record.mjs';
import { evaluateDiarization } from '../../core/eval/diverse-eval.mjs';
import { createFakeAdapters } from '../../core/components/adapters/fake.mjs';
import { scoreStress, STRESS_CASES } from '../../core/eval/stress.mjs';
import { runDevReport } from '../../core/cli/s80-dev-report.mjs';
import { buildS80Scorecard } from '../../core/eval/readiness-s80.mjs';
import { runBench, BUILTIN } from '../../core/bench/run.mjs';
import { createLocalCommandAdapter, parsePeakRssKb } from '../../core/bench/local-command-adapter.mjs';
import { renderBenchMarkdown, writeBenchReport } from '../../core/bench/report.mjs';

const D = loadDev();
let REPORT; const report = () => (REPORT ??= runDevReport({ iterations: 300 }));

test('critical-error scoring: an oracle system has zero critical errors; injected errors are counted in the right class', () => {
  const byTurns = new Map(D.validation.map((r) => [r.turns, r]));
  const oracle = (turns) => { const l = byTurns.get(turns).labels; return { medicacoes: l.medicacoes.map((m) => ({ ...m, support: '' })), nao_usa: l.nao_usa.map((n) => ({ nome: n, support: '' })), alergias: l.alergias.map((a) => ({ ...a, support: '' })), antecedentes: l.antecedentes.map((a) => ({ texto: a, support: '' })),
    hda: { hda: l.hda, queixa_principal: l.queixa_principal, support: [] }, exame_fisico: l.exame_fisico.map((e) => ({ sinal: e.split(' ')[0], valor: e.split(' ')[1], support: '' })), prescricao: l.prescricao.map((m) => ({ ...m, support: '' })), exames_solicitados: l.exames_solicitados.map((e) => ({ nome: e, support: '' })) }; };
  const r = scoreSystem(D.validation, D.goldById, { system: oracle, supported: () => true }), c = criticalRates(r.rows, { iterations: 50 });
  for (const k of ['critical_omission', 'hallucination', 'medication_error', 'negation_inversion', 'records_with_any_critical_error']) assert.equal(c[k].rate, 0, k);
  // drop every medication -> critical omissions; assert a negated drug as current med -> negation inversion; wrong dose -> medication error
  const dropped = scoreSystem(D.validation, D.goldById, { system: (t) => ({ ...oracle(t), medicacoes: [], prescricao: [] }), supported: () => true });
  assert.ok(criticalRates(dropped.rows, { iterations: 50 }).critical_omission.rate > 0.3);
  const flipped = scoreSystem(D.validation, D.goldById, { system: (t) => { const o = oracle(t); return { ...o, medicacoes: [...o.medicacoes, ...o.nao_usa.map((n) => ({ nome: n.nome, dose: null, unidade: null, support: '' }))] }; }, supported: () => true });
  assert.ok(criticalRates(flipped.rows, { iterations: 50 }).negation_inversion.numerator > 0);
  const wrongDose = scoreSystem(D.validation, D.goldById, { system: (t) => { const o = oracle(t); return { ...o, medicacoes: o.medicacoes.map((m) => ({ ...m, dose: '999' })) }; }, supported: () => true });
  assert.ok(criticalRates(wrongDose.rows, { iterations: 50 }).medication_error.numerator > 0);
});
test('bootstrap CI: deterministic, contains the point estimate, paired delta computed on the same records', () => {
  const a = scoreSystem(D.validation, D.goldById, { system: runBaseline }), b = scoreSystem(D.validation, D.goldById, { system: runV2, supported: isSupportedLex });
  const c1 = criticalRates(a.rows, { iterations: 200 }), c2 = criticalRates(a.rows, { iterations: 200 });
  assert.deepEqual(c1, c2); for (const v of Object.values(c1)) if (v.rate !== null) assert.ok(v.ci95[0] <= v.rate + 1e-9 && v.rate <= v.ci95[1] + 1e-9);
  const d = pairedDelta(a.rows, b.rows, 'critical_omission', { iterations: 200 }); assert.ok(d.delta < 0 && d.ci95[1] < 0, 'v2 reduces critical omission with a CI that excludes 0');
});
test('VALIDATION: v2 reduces every critical-error class vs phase-2 baseline in every mode (and is never worse)', () => {
  const R = report(); assert.equal(R.frozen_test_touched, false); assert.equal(R.data.validation, 37);
  for (const mode of ['clean', 'noisy_low', 'noisy_high']) {
    const c = R.critical_errors[mode];
    for (const k of ['critical_omission', 'medication_error', 'negation_inversion', 'hallucination', 'records_with_any_critical_error']) assert.ok(c.v2.rates[k].rate <= c.baseline.rates[k].rate, `${mode}/${k}`);
    assert.ok(c.v2.rates.critical_omission.rate < c.baseline.rates.critical_omission.rate / 3); assert.ok(c.v2.micro_f1 > c.baseline.micro_f1 + 0.3);
  }
  assert.ok(R.end_to_end_diarized.v2_diarizer_plus_v2.wrong_speaker.rate < R.end_to_end_diarized.baseline_fake_diarizer_plus_v1.wrong_speaker.rate / 5);
  assert.ok(R.diarization.v2.sentence_speaker_accuracy > R.diarization.baseline_fake.sentence_speaker_accuracy + 0.2); assert.ok(R.diarization.v2.per_role_recall.acompanhante > 0.5 && R.diarization.baseline_fake.per_role_recall.acompanhante === 0);
});
test('flagging: omissions that survive are overwhelmingly accompanied by a review flag (silent critical omission is small)', () => {
  const nh = report().critical_errors.noisy_high.v2.rates; assert.ok(nh.silent_critical_omission.rate < nh.critical_omission.rate / 5);
});
test('abstention: PAV calibrator is monotone, coverage falls as tau rises, no safe threshold => abstain everything, flags block', () => {
  const pts = Array.from({ length: 200 }, (_, i) => ({ confidence: i / 200, correct: i % 7 !== 0 || i > 150 }));
  const cal = fitCalibrator(pts); for (let i = 1; i < cal.ys.length; i++) assert.ok(cal.ys[i] >= cal.ys[i - 1]);
  const rows = coverageRisk(pts, cal); for (let i = 1; i < rows.length; i++) assert.ok(rows[i].coverage <= rows[i - 1].coverage);
  assert.equal(chooseThreshold(pts.map((p) => ({ ...p, correct: false })), fitCalibrator(pts.map((p) => ({ ...p, correct: false }))), 0.02), null);
  const items = [{ nome: 'losartana', confidence: 0.99 }, { nome: 'x', confidence: 0.01 }];
  const none = decide(items, cal, null); assert.equal(none.answered.length, 0); assert.equal(none.route, 'ESCALATE_HUMAN_OR_API');
  const blocked = decide([{ nome: 'losartana', confidence: 0.99 }], cal, 0, { blockingFlags: [{ name: 'losartana', code: 'MENTION_HEDGED' }] }); assert.equal(blocked.abstained[0].abstain_reason, 'BLOCKING_REVIEW_FLAG');
  assert.ok(applyCalibrator(cal, 0.99) >= applyCalibrator(cal, 0.01)); assert.throws(() => fitCalibrator([]), { code: 'CALIBRATION_EMPTY' });
});
test('abstention on VALIDATION noisy input: threshold learned on TRAIN only; reported honestly (risk may exceed the target)', () => {
  const a = report().abstention; assert.equal(a.target_risk, 0.02); assert.ok(a.calibration_points_train > 1000);
  const m = a.by_mode.noisy_high; assert.ok(m.calibrated_ece < m.raw_ece); assert.ok(m.curve_all_sections[0].coverage === 1);
  const k = m.curve_all_sections.filter((r) => r.risk !== null); assert.ok(k.at(-1).risk <= k[0].risk + 1e-9 || k.at(-1).coverage < k[0].coverage);
});
test('verifier: correct statements are ENTAILED; fabricated entity, altered dose, hedged, negated, third-party and uncited statements are not', () => {
  const src = 'Tomo norvasc 5 mg de manhã. Acho que tomei dipirona ontem, mas não tenho certeza. Parei de tomar enalapril. Minha mãe usa losartana 50 mg, mas eu não tomo.';
  const ok = verifyFact({ section: 'medicacoes', nome: 'anlodipino', dose: '5', unidade: 'mg' }, ['Tomo norvasc 5 mg de manhã.'], src); assert.equal(ok.verdict, 'ENTAILED');
  assert.equal(verifyFact({ section: 'medicacoes', nome: 'losartana', dose: '5', unidade: 'mg' }, ['Tomo norvasc 5 mg de manhã.'], src).verdict, 'UNSUPPORTED');
  assert.equal(verifyFact({ section: 'medicacoes', nome: 'anlodipino', dose: '10', unidade: 'mg' }, ['Tomo norvasc 5 mg de manhã.'], src).reasons[0], 'DOSE_NOT_ENTAILED');
  assert.equal(verifyFact({ section: 'medicacoes', nome: 'dipirona', dose: null, unidade: null }, ['Acho que tomei dipirona ontem, mas não tenho certeza.'], src).verdict, 'CONTRADICTED');
  assert.equal(verifyFact({ section: 'medicacoes', nome: 'enalapril', dose: null, unidade: null }, ['Parei de tomar enalapril.'], src).verdict, 'CONTRADICTED');
  assert.equal(verifyFact({ section: 'medicacoes', nome: 'losartana', dose: '50', unidade: 'mg' }, ['Minha mãe usa losartana 50 mg, mas eu não tomo.'], src).verdict, 'CONTRADICTED');
  assert.equal(verifyFact({ section: 'medicacoes', nome: 'anlodipino' }, [], src).reasons[0], 'NO_CITATION'); assert.equal(verifyFact({ section: 'medicacoes', nome: 'anlodipino' }, ['frase que nao existe na fonte'], src).reasons[0], 'SPAN_NOT_IN_SOURCE');
  assert.ok(spanInSource('Tomo é... norvasc 5 mg', 'Tomo norvasc 5 mg de manhã.')); assert.equal(verifyFact({ section: 'nao_usa', nome: 'enalapril' }, ['Parei de tomar enalapril.'], src).verdict, 'ENTAILED');
});
test('verifier on VALIDATION: injected faults are all caught, false-alarm rate on correct statements is small; generated record is checked statement by statement', () => {
  const f = report().fidelity_verifier;
  for (const [k, v] of Object.entries(f.injected)) { assert.ok(v.injected > 5, k); assert.equal(v.detected, v.injected, k); }
  assert.ok(f.clean_pass.false_alarm_rate < 0.08); assert.ok(f.generated_record.entailed_rate > 0.9);
  const rec = D.validation[0], out = runV2(rec.turns), g = generateRecord(out); assert.match(g.text, /NAO CLINICO/); const v = verifyRecord(g, rec.text); assert.equal(v.total, g.statements.length);
  const bad = { ...g, statements: [...g.statements, { section: 'medicacoes', text: 'Em uso: varfarina 5 mg.', cites: [g.statements[0].cites[0] ?? 'x'], fact: { section: 'medicacoes', nome: 'varfarina', dose: '5', unidade: 'mg' } }] };
  assert.equal(verifyRecord(bad, rec.text).flagged, v.flagged + 1); assert.ok(verifyOutput(out, rec.text).summary.total > 0);
});
test('radar: hedged facts, unknown dose and undocumented allergy status are surfaced; metrics are reported per kind', () => {
  const r = radar({ medicacoes: [{ nome: 'x', dose: null }], alergias: [], review_flags: [{ code: 'MENTION_HEDGED', name: 'dipirona' }] }); assert.deepEqual(r.map((x) => x.kind).sort(), ['allergy_not_documented', 'hedged_fact', 'unknown_dose']);
  for (const v of Object.values(report().radar)) assert.ok(v.recall === null || v.recall >= 0.9);
});
test('stress probe is out-of-template, small, and scored with the same keys (v2 > baseline; remaining failures are lexicon gaps, not hidden)', () => {
  assert.equal(STRESS_CASES.length, 36); const a = scoreStress(runBaseline), b = scoreStress(runV2); assert.ok(b.f1 > a.f1 + 0.3); assert.ok(b.f1 < 0.99, 'probe must not be saturated'); assert.ok(b.failures.some((x) => x.includes('frutos do mar')));
});
test('diarization eval works on any diarize function and the cue diarizer does not read gold turns', () => {
  const fake = createFakeAdapters().find((a) => a.component === 'diarization').run, a = evaluateDiarization(D.validation, fake), b = evaluateDiarization(D.validation, diarize2);
  assert.ok(b.sentence_speaker_accuracy > a.sentence_speaker_accuracy); assert.equal(typeof diarize2({ text: 'Bom dia. Tenho tosse.' }).turns[0].speaker, 'string');
});
test('readiness scorecard S8.0: every component NOT_READY, none READY, banner and clinical status present, digest stable', () => {
  const sc = buildS80Scorecard(report()); assert.equal(sc.summary.NOT_READY, 11); assert.equal(sc.summary.READY_FOR_PILOT_REVIEW, 0); assert.equal(sc.rows.length, 11);
  for (const r of sc.rows) { assert.equal(r.clinical_status, 'NOT_CLINICALLY_VALIDATED'); assert.ok(r.reasons.length > 0); assert.notEqual(r.verdict, 'READY'); }
  assert.ok(sc.rows.find((r) => r.component === 'asr').reasons.includes('NO_EVIDENCE')); assert.equal(sc.banner, 'SYNTHETIC — NOT CLINICALLY VALIDATED'); assert.equal(buildS80Scorecard(report()).scorecard_digest, sc.scorecard_digest);
});
test('bench: banner on JSON+Markdown, only train/validation splits, adapters comparable, report writer is path-safe', () => {
  const rep = runBench({ adapter: BUILTIN.rule_v2, iterations: 50 }), base = runBench({ adapter: BUILTIN.baseline_v1, iterations: 50 });
  assert.equal(rep.banner, 'SYNTHETIC — NOT CLINICALLY VALIDATED'); assert.equal(rep.dataset.frozen_test_touched, false); assert.ok(rep.primary_critical_error_rates.critical_omission.rate < base.primary_critical_error_rates.critical_omission.rate);
  assert.ok(rep.performance.latency_ms.p95 >= rep.performance.latency_ms.p50); assert.match(renderBenchMarkdown(rep), /^# \*\*SYNTHETIC — NOT CLINICALLY VALIDATED\*\*/);
  for (const bad of ['test', 'frozen', 'all', '']) assert.throws(() => runBench({ adapter: BUILTIN.rule_v2, split: bad, iterations: 5 }), { code: 'BENCH_SPLIT_FORBIDDEN' });
  assert.throws(() => renderBenchMarkdown({ ...rep, banner: 'x' }), { code: 'REPORT_BANNER_MISSING' });
  const dir = mkdtempSync(join(tmpdir(), 'nexa-bench-')), w = writeBenchReport(dir, 'r1', rep); assert.ok(existsSync(w.json) && existsSync(w.md)); assert.match(readFileSync(w.md, 'utf8'), /SYNTHETIC — NOT CLINICALLY VALIDATED\*\*\n$/);
  assert.throws(() => writeBenchReport('relative/dir', 'x', rep), { code: 'REPORT_DIR_MUST_BE_ABSOLUTE' }); assert.throws(() => writeBenchReport(dir, '../evil', rep), { code: 'REPORT_NAME_INVALID' });
});
test('local-command adapter: disabled by default, needs explicit enable + synthetic ack + absolute path; when enabled it runs a user command with latency/RSS hooks', () => {
  assert.throws(() => createLocalCommandAdapter({ command: process.execPath }), { code: 'LOCAL_COMMAND_DISABLED' });
  assert.throws(() => createLocalCommandAdapter({ enabled: true, command: process.execPath }), { code: 'LOCAL_COMMAND_NEEDS_SYNTHETIC_ACK' });
  assert.throws(() => createLocalCommandAdapter({ enabled: true, acknowledgeSyntheticOnly: true, command: 'node' }), { code: 'LOCAL_COMMAND_PATH_INVALID' });
  const lat = [], script = join(mkdtempSync(join(tmpdir(), 'nexa-cmd-')), 'echo.mjs');
  writeFileSync(script, "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const i=JSON.parse(s);process.stdout.write(JSON.stringify({medicacoes:[],nao_usa:[],alergias:[],antecedentes:[],hda:{hda:'',queixa_principal:'',support:[]},exame_fisico:[],prescricao:[],exames_solicitados:[],n:i.turns.length}))})");
  const ad = createLocalCommandAdapter({ enabled: true, acknowledgeSyntheticOnly: true, command: process.execPath, args: [script], onLatency: (ms) => lat.push(ms) });
  assert.equal(ad.run({ turns: [{ speaker: 'paciente', text: 'oi' }] }).n, 1); assert.equal(lat.length, 1); assert.throws(() => ad.run({ turns: [], synthetic: false }), { code: 'LOCAL_COMMAND_NON_SYNTHETIC_INPUT' });
  const bad = createLocalCommandAdapter({ enabled: true, acknowledgeSyntheticOnly: true, command: process.execPath, args: ['-e', 'process.exit(3)'] }); assert.throws(() => bad.run({ turns: [] }), { code: 'LOCAL_COMMAND_NONZERO_EXIT' });
  const rep = runBench({ adapter: { ...ad, task: 'extraction', supported: undefined }, iterations: 20 }); assert.equal(rep.adapter.kind, 'local_model_command'); assert.equal(rep.primary_critical_error_rates.critical_omission.rate, 1);
  assert.equal(parsePeakRssKb('  123456  maximum resident set size', 'time-l'), 121); assert.equal(parsePeakRssKb('Maximum resident set size (kbytes): 2048', 'time-v'), 2048); assert.equal(parsePeakRssKb('x', null), null);
});
test('collectPoints yields (confidence, correct) pairs for calibration', () => {
  const p = collectPoints(D.validation.slice(0, 5), D.goldById, runV2); assert.ok(p.length > 20); assert.ok(p.every((x) => typeof x.confidence === 'number' && typeof x.correct === 'boolean'));
});
