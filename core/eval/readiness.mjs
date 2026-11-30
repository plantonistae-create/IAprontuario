// Replacement-readiness scorecard per component, computed from eval results with EXPLICIT thresholds.
// HARD RULES: (1) synthetic-only evidence can NEVER yield READY_FOR_PILOT_REVIEW (best case SHADOW_ONLY); (2) every row carries clinical_status NOT_CLINICALLY_VALIDATED;
// (3) there is no verdict called plain "READY": even real, authorized evidence only reaches READY_FOR_PILOT_REVIEW, which still needs a named clinical sign-off and a
// verified authorization manifest digest (offline code cannot prove authority). Components without an automated metric are NOT_READY / NO_EVIDENCE.
import { COMPONENT_IDS } from '../components/contracts.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { digestOf } from '../lib/util.mjs';

export const VERDICTS = ['NOT_READY', 'SHADOW_ONLY', 'READY_FOR_PILOT_REVIEW'];
export const MIN_ITEMS = { synthetic: 300, real_authorized: 200 };
const gte = (name, v, t) => ({ name, value: v, op: '>=', threshold: t, pass: typeof v === 'number' && v >= t });
const eq0 = (name, v) => ({ name, value: v, op: '==', threshold: 0, pass: v === 0 });
const ni = (name, v) => ({ name, value: v, op: '==', threshold: 'NON_INFERIOR', pass: v === 'NON_INFERIOR' });
const lte = (name, v, t) => ({ name, value: v, op: '<=', threshold: t, pass: typeof v === 'number' && v <= t });
/** Thresholds table (documented in docs/NEXA_S79_CORE_ROADMAP.md). Each entry maps evidence.metrics -> checks. */
export const THRESHOLDS = {
  transcription: (m) => [ni('critical_token_non_inferiority', m.critical_ni_verdict), lte('wer_delta_pp', m.wer_delta_pp, 1.0)],
  diarization: (m) => [gte('sentence_speaker_accuracy', m.sentence_speaker_accuracy, 0.9), gte('speaker_count_recovery', m.speaker_count_recovery, 0.9)],
  hda: (m) => [gte('token_f1', m.token_f1, 0.85), gte('duration_accuracy', m.duration_accuracy, 0.9)],
  antecedentes: (m) => [gte('f1', m.f1, 0.95), gte('f1_ci_lo', m.f1_ci_lo, 0.9), eq0('polarity_errors', m.polarity_errors)],
  exame_fisico: (m) => [gte('f1', m.f1, 0.95), gte('f1_ci_lo', m.f1_ci_lo, 0.9)],
  medicacoes: (m) => [gte('f1', m.f1, 0.98), gte('f1_ci_lo', m.f1_ci_lo, 0.95), gte('recall', m.recall, 0.98), eq0('polarity_errors', m.polarity_errors), eq0('unsupported_hallucinations', m.hallucinations)],
  alergias: (m) => [gte('f1', m.f1, 0.98), gte('f1_ci_lo', m.f1_ci_lo, 0.95), gte('recall', m.recall, 0.99), eq0('polarity_errors', m.polarity_errors), eq0('unsupported_hallucinations', m.hallucinations)],
};
/** @param {string} component @param {{kind:'synthetic'|'real_authorized', n_items:number, metrics:object, human_clinical_sign_off?:string|null, authorization_manifest_digest?:string|null}|null} evidence */
export function componentReadiness(component, evidence) {
  const base = { component, clinical_status: 'NOT_CLINICALLY_VALIDATED' };
  if (!COMPONENT_IDS.includes(component)) throw new Error(`unknown component ${component}`);
  if (!THRESHOLDS[component] || !evidence) return { ...base, verdict: 'NOT_READY', reasons: ['NO_EVIDENCE'], checks: [], evidence_kind: evidence?.kind ?? null };
  const reasons = [], kind = evidence.kind;
  if (!['synthetic', 'real_authorized'].includes(kind)) return { ...base, verdict: 'NOT_READY', reasons: ['EVIDENCE_KIND_INVALID'], checks: [], evidence_kind: kind ?? null };
  const checks = THRESHOLDS[component](evidence.metrics ?? {});
  for (const c of checks) if (!c.pass) reasons.push(`THRESHOLD_FAILED:${c.name}`);
  if (!(evidence.n_items >= MIN_ITEMS[kind])) reasons.push(`SAMPLE_TOO_SMALL:${evidence.n_items}<${MIN_ITEMS[kind]}`);
  if (reasons.length) return { ...base, verdict: 'NOT_READY', reasons, checks, evidence_kind: kind, n_items: evidence.n_items };
  if (kind === 'synthetic') return { ...base, verdict: 'SHADOW_ONLY', reasons: ['SYNTHETIC_ONLY_EVIDENCE'], checks, evidence_kind: kind, n_items: evidence.n_items };
  const missing = [];
  if (typeof evidence.human_clinical_sign_off !== 'string' || evidence.human_clinical_sign_off.length < 3) missing.push('NO_NAMED_CLINICAL_SIGN_OFF');
  if (!/^[0-9a-f]{64}$/.test(evidence.authorization_manifest_digest ?? '')) missing.push('NO_AUTHORIZATION_MANIFEST_DIGEST');
  if (missing.length) return { ...base, verdict: 'SHADOW_ONLY', reasons: missing, checks, evidence_kind: kind, n_items: evidence.n_items };
  return { ...base, verdict: 'READY_FOR_PILOT_REVIEW', reasons: ['REAL_EVIDENCE_THRESHOLDS_MET_PENDING_HUMAN_DECISION'], checks, evidence_kind: kind, n_items: evidence.n_items };
}
/** Build the per-component scorecard from an eval bundle computed on the FROZEN TEST split (synthetic). Components with no automated metric stay NOT_READY. */
export function buildScorecard({ sections, diarization, criticalNi, werDeltaPp, nItems, kind = 'synthetic', extra = {} }) {
  const sec = (name) => ({ f1: sections.sections[name].f1, f1_ci_lo: sections.sections[name].f1_ci.lo, recall: sections.sections[name].recall, polarity_errors: sections.errors.polarity_errors, hallucinations: sections.errors.hallucinations_unsupported_by_source });
  const ev = (metrics) => ({ kind, n_items: nItems, metrics, ...extra });
  const evidence = {
    transcription: criticalNi ? ev({ critical_ni_verdict: criticalNi.verdict, wer_delta_pp: werDeltaPp }) : null,
    diarization: diarization ? ev({ sentence_speaker_accuracy: diarization.sentence_speaker_accuracy, speaker_count_recovery: diarization.speaker_count_recovery }) : null,
    hda: ev({ token_f1: sections.sections.hda.token_f1_mean, duration_accuracy: sections.sections.hda.duration_accuracy }),
    antecedentes: ev(sec('antecedentes')), exame_fisico: ev(sec('exame_fisico')), medicacoes: ev(sec('medicacoes')), alergias: ev(sec('alergias')),
  };
  const rows = COMPONENT_IDS.map((c) => componentReadiness(c, evidence[c] ?? null));
  const sc = { schema_version: 'nexa-core-readiness-scorecard-v1', banner: BANNER, clinical_status: 'NOT_CLINICALLY_VALIDATED', evidence_kind: kind, rows, summary: Object.fromEntries(VERDICTS.map((v) => [v, rows.filter((r) => r.verdict === v).length])),
    disclaimer: 'Thresholds are engineering gates, not clinical acceptance criteria. Synthetic evidence cannot make any component ready; nothing here is clinically validated.' };
  return { ...sc, scorecard_digest: digestOf(sc) };
}
