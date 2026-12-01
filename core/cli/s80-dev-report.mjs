#!/usr/bin/env node
// S8.0 DEVELOPMENT report: baseline(phase-2) vs v2 on the VALIDATION split (calibration/threshold selection on TRAIN only). Never reads the frozen split
// (see core/dev/dev-data.mjs). Prints JSON; writes nothing. SYNTHETIC — NOT CLINICALLY VALIDATED.
//   node core/cli/s80-dev-report.mjs
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadDev } from '../dev/dev-data.mjs';
import { digestOf } from '../lib/util.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { runBaseline, evaluateDiarization } from '../eval/diverse-eval.mjs';
import { scoreSystem, criticalRates, pairedDelta, collectPoints, CRITICAL_CLASSES } from '../eval/critical-errors.mjs';
import { scoreStress } from '../eval/stress.mjs';
import { calibrationReport } from '../eval/calibration.mjs';
import { createFakeAdapters } from '../components/adapters/fake.mjs';
import { runV2, prepare } from '../components/v2/extract.mjs';
import { diarize2 } from '../components/v2/diarize.mjs';
import { isSupportedLex, verifyFact, verifyOutput } from '../components/v2/verifier.mjs';
import { fitCalibrator, applyCalibrator, coverageRisk, chooseThreshold, BLOCKING_FLAG_CODES } from '../components/v2/abstain.mjs';
import { generateRecord, verifyRecord, radar, goldPending, RADAR_KINDS } from '../components/v2/record.mjs';
import { NAME_TO_GENERIC } from '../components/v2/lexicon.mjs';

export const TARGET_RISK = 0.02;
const wilson = (k, n) => { if (!n) return [null, null]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n); return [(c - m) / d, (c + m) / d]; };
const slimRates = (rates) => Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, { rate: v.rate, ci95: v.ci95, n: `${v.numerator}/${v.denominator}` }]));
const fakeDiar = createFakeAdapters().find((a) => a.component === 'diarization').run;

export function runDevReport({ iterations = 1000 } = {}) {
  const D = loadDev(), out = { banner: BANNER, status: 'NOT_CLINICALLY_VALIDATED', split_used: 'validation (metrics) + train (calibration/threshold only)', frozen_test_touched: false,
    data: { train: D.train.length, validation: D.validation.length, validation_ids_digest: digestOf(D.ids.validation), train_ids_digest: digestOf(D.ids.train) } };
  // ---- critical errors baseline vs v2 per mode ----
  out.critical_errors = {};
  for (const mode of ['clean', 'noisy_low', 'noisy_high']) {
    const a = scoreSystem(D.validation, D.goldById, { system: runBaseline, mode }), b = scoreSystem(D.validation, D.goldById, { system: runV2, mode, supported: isSupportedLex });
    out.critical_errors[mode] = { baseline: { micro_f1: a.micro_f1, rates: slimRates(criticalRates(a.rows, { iterations })), errors: a.errors }, v2: { micro_f1: b.micro_f1, rates: slimRates(criticalRates(b.rows, { iterations })), errors: b.errors },
      paired_delta_v2_minus_baseline: Object.fromEntries([...CRITICAL_CLASSES, 'silent_critical_omission', 'records_with_any_critical_error'].filter((c) => c !== 'wrong_speaker' || mode === 'clean').map((c) => [c, pairedDelta(a.rows, b.rows, c, { iterations })])),
      sections_f1: Object.fromEntries(Object.keys(b.sections).filter((k) => b.sections[k].f1 !== undefined).map((k) => [k, { baseline: a.sections[k].f1, v2: b.sections[k].f1, v2_ci95: [b.sections[k].f1_ci.lo, b.sections[k].f1_ci.hi] }])),
      hda: { baseline: a.sections.hda, v2: b.sections.hda } };
  }
  // ---- end-to-end speaker attribution through a diarizer (clean mode) ----
  const e2a = scoreSystem(D.validation, D.goldById, { system: runBaseline, diarize: fakeDiar }), e2b = scoreSystem(D.validation, D.goldById, { system: runV2, diarize: diarize2, supported: isSupportedLex });
  out.end_to_end_diarized = { baseline_fake_diarizer_plus_v1: slimRates(criticalRates(e2a.rows, { iterations })), v2_diarizer_plus_v2: slimRates(criticalRates(e2b.rows, { iterations })), baseline_wrong_speaker: e2a.errors.speaker_attribution, v2_wrong_speaker: e2b.errors.speaker_attribution };
  out.diarization = { baseline_fake: evaluateDiarization(D.validation, fakeDiar), v2: evaluateDiarization(D.validation, diarize2), v2_on_train: evaluateDiarization(D.train, diarize2) };
  // ---- abstention: calibrate + threshold on TRAIN, evaluate on VALIDATION ----
  const trainPts = ['clean', 'noisy_low', 'noisy_high'].flatMap((m) => collectPoints(D.train, D.goldById, runV2, { mode: m })), cal = fitCalibrator(trainPts), tau = chooseThreshold(trainPts, cal, TARGET_RISK);
  out.abstention = { target_risk: TARGET_RISK, calibration_points_train: trainPts.length, tau_chosen_on_train: tau, by_mode: {} };
  for (const mode of ['clean', 'noisy_low', 'noisy_high']) {
    const pts = collectPoints(D.validation, D.goldById, runV2, { mode }), crit = pts.filter((p) => ['medicacoes', 'prescricao', 'alergias', 'nao_usa'].includes(p.section));
    out.abstention.by_mode[mode] = { items: pts.length, raw_ece: calibrationReport(pts).ece, calibrated_ece: calibrationReport(pts.map((p) => ({ ...p, confidence: applyCalibrator(cal, p.confidence) }))).ece, no_abstention_error_rate: pts.filter((p) => !p.correct).length / pts.length,
      curve_all_sections: coverageRisk(pts, cal), curve_critical_sections: coverageRisk(crit, cal),
      at_tau: tau === null ? null : { all: coverageRisk(pts, cal, [tau])[0], critical_sections: coverageRisk(crit, cal, [tau])[0] } };
  }
  // record-level abstention by review flags (noisy_high): fraction of records with any critical error that were flagged for review
  const nh = scoreSystem(D.validation, D.goldById, { system: runV2, mode: 'noisy_high', supported: isSupportedLex }), withErr = nh.rows.filter((r) => r.any_critical), blocked = nh.outs.map((o) => (o.review_flags ?? []).some((f) => BLOCKING_FLAG_CODES.has(f.code)));
  out.abstention.record_level_noisy_high = { records_with_critical_error: withErr.length, of_which_flagged_by_blocking_flag: nh.rows.filter((r, i) => r.any_critical && blocked[i]).length, records_flagged_total: blocked.filter(Boolean).length, records: nh.rows.length };
  // ---- fidelity verifier ----
  const fid = { clean_pass: { total: 0, entailed: 0 }, injected: {} }, inj = { fabricated_entity: [0, 0], altered_dose: [0, 0], negated_asserted_as_current: [0, 0], hedged_asserted_as_current: [0, 0], wrong_numeric_exam_value: [0, 0] };
  const drugs = [...new Set(NAME_TO_GENERIC.values())];
  for (const rec of D.validation) {
    const o = runV2(rec.turns), v = verifyOutput(o, rec.text); fid.clean_pass.total += v.summary.total; fid.clean_pass.entailed += v.summary.entailed;
    for (const m of o.medicacoes) {
      const other = drugs[(drugs.indexOf(m.nome) + 7) % drugs.length]; inj.fabricated_entity[1]++; if (verifyFact({ section: 'medicacoes', nome: other, dose: m.dose, unidade: m.unidade }, [m.support], rec.text).verdict !== 'ENTAILED') inj.fabricated_entity[0]++;
      if (m.dose) { inj.altered_dose[1]++; const bad = String(Number(m.dose.replace(',', '.')) + 13).replace('.', ','); if (verifyFact({ section: 'medicacoes', nome: m.nome, dose: bad, unidade: m.unidade }, [m.support], rec.text).verdict !== 'ENTAILED') inj.altered_dose[0]++; }
    }
    for (const n of o.nao_usa) { inj.negated_asserted_as_current[1]++; if (verifyFact({ section: 'medicacoes', nome: n.nome, dose: null, unidade: null }, [n.support], rec.text).verdict !== 'ENTAILED') inj.negated_asserted_as_current[0]++; }
    for (const f of o.review_flags.filter((x) => x.code === 'MENTION_HEDGED')) { inj.hedged_asserted_as_current[1]++; if (verifyFact({ section: 'medicacoes', nome: f.name, dose: null, unidade: null }, [f.support], rec.text).verdict !== 'ENTAILED') inj.hedged_asserted_as_current[0]++; }
    for (const e of o.exame_fisico.filter((x) => x.sinal === 'fc')) { inj.wrong_numeric_exam_value[1]++; if (verifyFact({ section: 'exame_fisico', sinal: 'fc', valor: String(Number(e.valor) + 7) }, [e.support], rec.text).verdict !== 'ENTAILED') inj.wrong_numeric_exam_value[0]++; }
  }
  for (const [k, [d, n]] of Object.entries(inj)) fid.injected[k] = { detected: d, injected: n, detection_rate: n ? d / n : null, wilson95: wilson(d, n) };
  fid.clean_pass.false_alarm_rate = 1 - fid.clean_pass.entailed / fid.clean_pass.total; fid.clean_pass.false_alarm_wilson95 = wilson(fid.clean_pass.total - fid.clean_pass.entailed, fid.clean_pass.total);
  let gs = 0, ge = 0; for (const rec of D.validation) { const g = generateRecord(runV2(rec.turns)), v = verifyRecord(g, rec.text); gs += v.total; ge += v.total - v.flagged; }
  fid.generated_record = { statements: gs, entailed: ge, entailed_rate: ge / gs };
  out.fidelity_verifier = fid;
  // ---- radar ----
  const rk = Object.fromEntries(RADAR_KINDS.map((k) => [k, { tp: 0, fp: 0, fn: 0 }]));
  for (const rec of D.validation) { const got = new Set(radar(runV2(rec.turns)).map((x) => x.kind)), want = goldPending(rec, D.goldById.get(rec.record_id)); for (const k of RADAR_KINDS) { if (got.has(k) && want.has(k)) rk[k].tp++; else if (got.has(k)) rk[k].fp++; else if (want.has(k)) rk[k].fn++; } }
  out.radar = Object.fromEntries(Object.entries(rk).map(([k, v]) => [k, { ...v, precision: v.tp + v.fp ? v.tp / (v.tp + v.fp) : null, recall: v.tp + v.fn ? v.tp / (v.tp + v.fn) : null }]));
  // ---- stress probe (single measurement; see core/eval/stress.mjs) ----
  out.stress_probe = { baseline: (({ failures, ...r }) => r)(scoreStress(runBaseline)), v2: scoreStress(runV2), note: 'hand-written, same author, NOT independent. v2 first measurement: 0.824 F1 (tp 28, fp 4, fn 8). Probe failures then led to fixes ("nunca tomei"/"jamais" negation, "a mae dele" kinship, clause-scope of negation in antecedentes): 0.912 (31/1/5) after, so the post-fix number is contaminated by that fixing; remaining failures are lexicon gaps (frutos do mar, vitamina D, unidades, "aumentar")' };
  // ---- latency / memory (method: wall clock over the validation records, in-process; RSS delta is approximate) ----
  const time = (f) => { const t0 = performance.now(); for (const r of D.validation) f(r.turns); return (performance.now() - t0) / D.validation.length; }, rss0 = process.memoryUsage().rss;
  out.latency_ms_per_record = { baseline: time(runBaseline), v2_extract: time(runV2), v2_diarize_from_text: (() => { const t0 = performance.now(); for (const r of D.validation) diarize2({ text: r.turns.map((t) => t.text).join(' ') }); return (performance.now() - t0) / D.validation.length; })(), rss_mb_after: (process.memoryUsage().rss - rss0) / 1e6, method: 'performance.now over validation records, single process, no warm-up discard; RSS delta approximate' };
  void prepare;
  return out;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.stdout.write(JSON.stringify(runDevReport(), null, 1) + '\n');
