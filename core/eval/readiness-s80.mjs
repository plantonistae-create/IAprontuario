// S8.0 readiness scorecard over the 11 phase-3 components, computed from the VALIDATION dev report with critical-error ceilings evaluated on the HARDEST mode (noisy_high),
// using the UPPER bound of the 95% CI. Same hard rules as readiness.mjs: synthetic evidence caps at SHADOW_ONLY, there is no plain "READY", every row is NOT_CLINICALLY_VALIDATED.
// Also gated by sample size (>= 300 synthetic items; validation has 37) and by "no model license approved". Result today: all NOT_READY.
import { BANNER } from '../schemas/manifests.mjs';
import { digestOf } from '../lib/util.mjs';
import { MIN_ITEMS } from './readiness.mjs';
import { COMPONENT_SPEC_IDS } from '../components/specs/specs-data.mjs';

export const CEILINGS = { critical_omission: 0.02, medication_error: 0.01, hallucination: 0.005, negation_inversion: 0.005, wrong_speaker: 0.01, records_with_any_critical_error: 0.05 };
const le = (name, v, t) => ({ name, value: v, op: '<=', threshold: t, pass: typeof v === 'number' && v <= t });
const ge = (name, v, t) => ({ name, value: v, op: '>=', threshold: t, pass: typeof v === 'number' && v >= t });
const hi = (r) => r?.ci95?.[1] ?? null;
/** @param {object} R report from runDevReport() @param {{license_approved?:boolean}} o */
export function buildS80Scorecard(R, { license_approved = false } = {}) {
  const mh = R.critical_errors.noisy_high, hard = mh.v2, n = R.data.validation, d = R.diarization.v2, e2e = R.end_to_end_diarized.v2_diarizer_plus_v2.wrong_speaker, rd = R.radar, fv = R.fidelity_verifier;
  const rec = (k) => hi(hard.rates[k]);
  const ev = {
    asr: null,
    diarization: [ge('sentence_speaker_accuracy', d.sentence_speaker_accuracy, 0.9), ge('speaker_count_recovery', d.speaker_count_recovery, 0.9), ge('acompanhante_recall', d.per_role_recall.acompanhante, 0.9)],
    speaker_attribution: [le('wrong_speaker_ci_hi_end_to_end', hi(e2e), CEILINGS.wrong_speaker)],
    symptom_extraction: [ge('hda_duration_accuracy_noisy_high', mh.hda.v2.duration_accuracy, 0.9), ge('hda_token_f1_noisy_high', mh.hda.v2.token_f1_mean, 0.85)],
    negation_temporality: [le('negation_inversion_ci_hi_noisy_high', rec('negation_inversion'), CEILINGS.negation_inversion)],
    comorbidities: [ge('antecedentes_f1_ci_lo_noisy_high', mh.sections_f1.antecedentes.v2_ci95[0], 0.9), le('negation_inversion_ci_hi_noisy_high', rec('negation_inversion'), CEILINGS.negation_inversion)],
    medications_allergies: [le('critical_omission_ci_hi', rec('critical_omission'), CEILINGS.critical_omission), le('medication_error_ci_hi', rec('medication_error'), CEILINGS.medication_error), le('hallucination_ci_hi', rec('hallucination'), CEILINGS.hallucination), le('negation_inversion_ci_hi', rec('negation_inversion'), CEILINGS.negation_inversion)],
    clinical_structuring: [le('records_with_any_critical_error_ci_hi', rec('records_with_any_critical_error'), CEILINGS.records_with_any_critical_error)],
    pending_items_radar: [ge('min_recall_over_kinds', Math.min(...Object.values(rd).map((x) => x.recall ?? 1)), 0.95), ge('min_precision_over_kinds', Math.min(...Object.values(rd).map((x) => x.precision ?? 1)), 0.9)],
    record_generation: [ge('statements_entailed_rate', fv.generated_record.entailed_rate, 1.0)],
    source_fidelity_verification: [ge('min_injected_fault_detection_wilson_lo', Math.min(...Object.values(fv.injected).map((x) => x.wilson95[0])), 0.99), le('false_alarm_rate', fv.clean_pass.false_alarm_rate, 0.01)],
  };
  const rows = COMPONENT_SPEC_IDS.map((component) => {
    const base = { component, clinical_status: 'NOT_CLINICALLY_VALIDATED' }, checks = ev[component];
    if (!checks) return { ...base, verdict: 'NOT_READY', reasons: ['NO_EVIDENCE'], checks: [] };
    const reasons = checks.filter((c) => !c.pass).map((c) => `THRESHOLD_FAILED:${c.name}`);
    if (!(n >= MIN_ITEMS.synthetic)) reasons.push(`SAMPLE_TOO_SMALL:${n}<${MIN_ITEMS.synthetic}`);
    if (!license_approved && !['diarization', 'speaker_attribution', 'negation_temporality', 'comorbidities', 'medications_allergies', 'clinical_structuring', 'pending_items_radar', 'record_generation', 'source_fidelity_verification', 'symptom_extraction'].includes(component)) reasons.push('NO_MODEL_LICENSE_APPROVED');
    return { ...base, verdict: reasons.length ? 'NOT_READY' : 'SHADOW_ONLY', reasons: reasons.length ? reasons : ['SYNTHETIC_ONLY_EVIDENCE'], checks };
  });
  const sc = { schema_version: 'nexa-core-readiness-scorecard-s80-v1', banner: BANNER, clinical_status: 'NOT_CLINICALLY_VALIDATED', evidence_kind: 'synthetic', evidence_split: 'validation', ceilings: CEILINGS, rows, summary: { NOT_READY: rows.filter((r) => r.verdict === 'NOT_READY').length, SHADOW_ONLY: rows.filter((r) => r.verdict === 'SHADOW_ONLY').length, READY_FOR_PILOT_REVIEW: 0 },
    disclaimer: 'Engineering gates, not clinical acceptance criteria. Synthetic evidence authored by the same author as the systems cannot make any component ready. READY_FOR_PILOT_REVIEW is unreachable from synthetic evidence.' };
  return { ...sc, scorecard_digest: digestOf(sc) };
}
