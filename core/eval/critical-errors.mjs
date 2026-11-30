// S8.0 PRIMARY metrics: critical-error rates (critical omission, hallucination, medication error, negation/polarity inversion, wrong speaker) per system, with record-level bootstrap CIs.
// Aggregate F1 is secondary. Built on the phase-2 evaluator (evaluateSections returnPer) so baseline(phase2) and new systems are scored by identical code. SYNTHETIC ONLY.
import { mulberry32, seedFromString } from '../lib/util.mjs';
import { evaluateSections } from './diverse-eval.mjs';

export const CRITICAL_CLASSES = ['critical_omission', 'hallucination', 'medication_error', 'negation_inversion', 'wrong_speaker'];
const MEDSEC = ['medicacoes', 'prescricao'];
const CRIT_OM = /^(?:medicacoes|prescricao):|^alergias:.*\|presente$/;

/** One row per record with the counts needed for every critical-error rate. @returns {{rows:object[], summary:object}} */
export function scoreSystem(records, goldById, { system, mode = 'clean', diarize = null, supported } = {}) {
  const outs = [], wrapped = (t) => { const o = system(t); outs.push(o); return o; };
  const res = evaluateSections(records, goldById, { system: wrapped, mode, diarize, supported, returnPer: true });
  const rows = res.per.map((p, i) => {
    const rec = records[i], flagged = (outs[i].review_flags ?? []).length > 0;
    const goldCrit = (rec.labels.medicacoes ?? []).length + (rec.labels.prescricao ?? []).length + (rec.labels.alergias ?? []).filter((a) => a.status === 'presente').length;
    const critOm = p.omission.filter((x) => CRIT_OM.test(x)).length;
    const extractedAll = Object.values(p.sec).reduce((a, s) => a + s.tp + s.fp, 0), extractedMed = MEDSEC.reduce((a, s) => a + p.sec[s].tp + p.sec[s].fp, 0);
    const medErr = [...p.attribute, ...p.false_positive].filter((x) => MEDSEC.some((s) => x.startsWith(s + ':'))).length;
    const row = { id: p.id, gold_critical: goldCrit, critical_omission: critOm, silent_critical_omission: flagged ? 0 : critOm, extracted_all: extractedAll, hallucination: p.hallucination.length, extracted_med: extractedMed, medication_error: medErr,
      negation_inversion: p.polarity.length, speaker_checked: p.speaker.checked, wrong_speaker: p.speaker.errors.length, flagged };
    row.any_critical = row.critical_omission + row.hallucination + row.medication_error + row.negation_inversion + row.wrong_speaker > 0 ? 1 : 0;
    return row;
  });
  return { rows, sections: res.sections, micro_f1: res.micro_all_sections.f1, errors: res.errors, outs };
}
const RATE_DEFS = {
  critical_omission: ['critical_omission', 'gold_critical'], silent_critical_omission: ['silent_critical_omission', 'gold_critical'], hallucination: ['hallucination', 'extracted_all'], medication_error: ['medication_error', 'extracted_med'],
  negation_inversion: ['negation_inversion', 'extracted_all'], wrong_speaker: ['wrong_speaker', 'speaker_checked'], records_with_any_critical_error: ['any_critical', null],
};
const ratio = (rows, idx, num, den) => { let a = 0, b = 0; for (const i of idx) { a += rows[i][num]; b += den ? rows[i][den] : 1; } return b ? a / b : null; };
/** Point rate + percentile bootstrap 95% CI (resampling RECORDS). Counts reported too. */
export function criticalRates(rows, { iterations = 1000, seed = 'nexa-s80-critical-ci' } = {}) {
  const n = rows.length, all = Array.from({ length: n }, (_, i) => i), out = {};
  for (const [name, [num, den]] of Object.entries(RATE_DEFS)) {
    const rnd = mulberry32(seedFromString(seed + name)), vals = [];
    for (let it = 0; it < iterations; it++) { const v = ratio(rows, Array.from({ length: n }, () => Math.floor(rnd() * n)), num, den); if (v !== null) vals.push(v); }
    vals.sort((a, b) => a - b);
    out[name] = { rate: ratio(rows, all, num, den), ci95: vals.length ? [vals[Math.floor(0.025 * vals.length)], vals[Math.min(vals.length - 1, Math.floor(0.975 * vals.length))]] : [null, null], numerator: rows.reduce((s, r) => s + r[num], 0), denominator: den ? rows.reduce((s, r) => s + r[den], 0) : n };
  }
  return out;
}
/** Paired bootstrap of (new - baseline) rate difference on the SAME records; CI excluding 0 => the difference is not explained by record sampling. */
export function pairedDelta(rowsA, rowsB, name, { iterations = 1000, seed = 'nexa-s80-delta-ci' } = {}) {
  const [num, den] = RATE_DEFS[name], n = rowsA.length, rnd = mulberry32(seedFromString(seed + name)), vals = [], all = Array.from({ length: n }, (_, i) => i);
  for (let it = 0; it < iterations; it++) { const idx = Array.from({ length: n }, () => Math.floor(rnd() * n)); const a = ratio(rowsA, idx, num, den), b = ratio(rowsB, idx, num, den); if (a !== null && b !== null) vals.push(b - a); }
  vals.sort((x, y) => x - y);
  return { delta: ratio(rowsB, all, num, den) - ratio(rowsA, all, num, den), ci95: [vals[Math.floor(0.025 * vals.length)], vals[Math.min(vals.length - 1, Math.floor(0.975 * vals.length))]] };
}

/** Per-item (confidence, correct) points for abstention calibration: correct = the item's key is in the gold set of its section. */
export function collectPoints(records, goldById, system, { mode = 'clean' } = {}) {
  const keyOf = { medicacoes: (x) => `${x.nome}|${x.dose ?? ''}|${x.unidade ?? ''}`, prescricao: (x) => `${x.nome}|${x.dose ?? ''}|${x.unidade ?? ''}`, alergias: (x) => `${x.substancia}|${x.status}`, antecedentes: (x) => x.texto, nao_usa: (x) => x.nome,
    exame_fisico: (x) => `${x.sinal} ${x.valor}`, exames_solicitados: (x) => x.nome };
  const goldOf = { medicacoes: (l) => (l.medicacoes ?? []).map(keyOf.medicacoes), prescricao: (l) => (l.prescricao ?? []).map(keyOf.prescricao), alergias: (l) => (l.alergias ?? []).map(keyOf.alergias), antecedentes: (l) => l.antecedentes ?? [], nao_usa: (l) => l.nao_usa ?? [], exame_fisico: (l) => l.exame_fisico ?? [], exames_solicitados: (l) => l.exames_solicitados ?? [] };
  const pts = [];
  for (const rec of records) {
    const turns = mode === 'clean' ? rec.turns : goldById.get(rec.record_id).noisy[mode.replace('noisy_', '')], out = system(turns);
    for (const sec of Object.keys(keyOf)) { const g = new Set(goldOf[sec](rec.labels)); for (const x of out[sec] ?? []) pts.push({ section: sec, confidence: x.confidence ?? 0.5, correct: g.has(keyOf[sec](x)), id: rec.record_id }); }
  }
  return pts;
}
export { evaluateSections };
