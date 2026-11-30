#!/usr/bin/env node
// Builds core/components/specs/<component>.json and docs/NEXA_S80_CORE_COMPONENTS.md from specs-data.mjs + model-registry.json + the validation dev report.
// Deterministic (no timestamps, no timings). `--write` writes the files; without it prints a summary. SYNTHETIC — NOT CLINICALLY VALIDATED. Nothing is approved.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { SPECS, SPEC_VERSION, COMPONENT_SPEC_IDS } from './specs-data.mjs';
import { loadRegistry } from '../../training/license-gate.mjs';
import { runDevReport } from '../../cli/s80-dev-report.mjs';
import { BANNER } from '../../schemas/manifests.mjs';
import { digestOf, CoreError } from '../../lib/util.mjs';

const here = dirname(fileURLToPath(import.meta.url)), DOC = join(here, '..', '..', '..', 'docs', 'NEXA_S80_CORE_COMPONENTS.md');
const r3 = (x) => (x === null || x === undefined ? null : Math.round(x * 1000) / 1000);
const rate = (o) => (o ? { rate: r3(o.rate), ci95: o.ci95.map(r3), n: o.n ?? `${o.numerator}/${o.denominator}` } : null);
const modes = ['clean', 'noisy_low', 'noisy_high'];
function measuredFor(key, R) {
  const ce = R.critical_errors, per = (f) => Object.fromEntries(modes.map((m) => [m, f(ce[m])])), pair = (name) => (c) => ({ baseline_phase2: rate(c.baseline.rates[name]), v2: rate(c.v2.rates[name]) });
  const sec = (name) => (c) => ({ baseline_phase2_f1: r3(c.sections_f1[name].baseline), v2_f1: r3(c.sections_f1[name].v2), v2_f1_ci95: c.sections_f1[name].v2_ci95.map(r3) });
  switch (key) {
    case 'diarization': return { baseline_fake_double: pick(R.diarization.baseline_fake), v2_cue_diarizer: pick(R.diarization.v2), note: 'text-level only; acoustic DER not measurable' };
    case 'speaker': return { end_to_end_wrong_speaker: { baseline_fake_diarizer_plus_v1: rate(R.end_to_end_diarized.baseline_fake_diarizer_plus_v1.wrong_speaker), v2_diarizer_plus_v2: rate(R.end_to_end_diarized.v2_diarizer_plus_v2.wrong_speaker) }, turn_level_clean: per(pair('wrong_speaker')).clean };
    case 'hda': return per((c) => ({ baseline_phase2: { token_f1: r3(c.hda.baseline.token_f1_mean), duration_accuracy: r3(c.hda.baseline.duration_accuracy) }, v2: { token_f1: r3(c.hda.v2.token_f1_mean), duration_accuracy: r3(c.hda.v2.duration_accuracy) } }));
    case 'negation': return per((c) => ({ negation_inversion: pair('negation_inversion')(c), hda_duration_accuracy_v2: r3(c.hda.v2.duration_accuracy), nao_usa: sec('nao_usa')(c) }));
    case 'antecedentes': return per((c) => ({ antecedentes: sec('antecedentes')(c), negation_inversion: pair('negation_inversion')(c) }));
    case 'medications': return { critical: per((c) => ({ critical_omission: pair('critical_omission')(c), silent_critical_omission: pair('silent_critical_omission')(c), medication_error: pair('medication_error')(c), negation_inversion: pair('negation_inversion')(c), hallucination: pair('hallucination')(c) })), section_f1_clean: Object.fromEntries(['medicacoes', 'alergias', 'prescricao', 'nao_usa'].map((s) => [s, sec(s)(ce.clean)])),
      abstention: { target_risk: R.abstention.target_risk, tau_from_train: R.abstention.tau_chosen_on_train, noisy_high_critical_sections_at_tau: R.abstention.by_mode.noisy_high.at_tau?.critical_sections ?? null } };
    case 'structuring': return { micro_f1: per((c) => ({ baseline_phase2: r3(c.baseline.micro_f1), v2: r3(c.v2.micro_f1) })), records_with_any_critical_error: per(pair('records_with_any_critical_error')), stress_probe: { baseline_phase2_f1: r3(R.stress_probe.baseline.f1), v2_f1: r3(R.stress_probe.v2.f1), cases: R.stress_probe.v2.cases } };
    case 'radar': return R.radar;
    case 'record': return R.fidelity_verifier.generated_record;
    case 'fidelity': return { injected_fault_detection: Object.fromEntries(Object.entries(R.fidelity_verifier.injected).map(([k, v]) => [k, { detected: v.detected, injected: v.injected, wilson95: v.wilson95.map(r3) }])), false_alarm_on_correct: { rate: r3(R.fidelity_verifier.clean_pass.false_alarm_rate), wilson95: R.fidelity_verifier.clean_pass.false_alarm_wilson95.map(r3), n: R.fidelity_verifier.clean_pass.total } };
    default: return null;
  }
}
const pick = (d) => ({ speaker_count_recovery: r3(d.speaker_count_recovery), sentence_speaker_accuracy: r3(d.sentence_speaker_accuracy), per_role_recall: Object.fromEntries(Object.entries(d.per_role_recall).map(([k, v]) => [k, r3(v)])) });

export function buildSpecs({ report = runDevReport({ iterations: 1000 }), registry = loadRegistry() } = {}) {
  const byId = new Map(registry.models.map((m) => [m.id, m])), files = {}, regDigest = digestOf(registry);
  for (const id of COMPONENT_SPEC_IDS) {
    const s = SPECS[id];
    const candidates = s.candidates.map((c) => {
      if (!c.registry_id) return { kind: 'implemented_in_repo', role: c.role, approach: c.approach, module: c.module, license: 'own code (no third-party model)', approved: false };
      const m = byId.get(c.registry_id); if (!m) throw new CoreError('SPEC_UNKNOWN_REGISTRY_ID', c.registry_id);
      return { registry_id: m.id, role: c.role, approach: c.approach, verification_status: m.verification_status, source_url: m.source_url, retrieved_at: m.retrieved_at, license_id: m.license_id, weights_license: m.weights_license, code_license: m.code_license, dependency_licenses: m.dependency_licenses, commercial_clinical_terms: m.commercial_clinical_terms,
        license_risk: m.license_risk, hardware: { params_b: m.params_b, fp16_gb_estimate: m.fp16_gb_estimate, int4_gb_estimate: m.quantized_4bit_gb_estimate, basis: m.hardware_basis }, ptbr_evidence: m.ptbr_evidence, approved: false, approval_flags: { license_reviewed: m.license_reviewed, commercial_use: m.commercial_use, fine_tuning_allowed: m.fine_tuning_allowed, redistribution_allowed: m.redistribution_allowed } };
    });
    const spec = { schema_version: SPEC_VERSION, banner: BANNER, clinical_status: 'NOT_CLINICALLY_VALIDATED', component: id, title: s.title, current_provider: s.current, scope: s.scope, readiness: { verdict: 'NOT_READY', max_possible_on_synthetic_evidence: 'SHADOW_ONLY', reasons: ['SYNTHETIC_ONLY_EVIDENCE', 'NO_REAL_AUTHORIZED_DATA', 'NO_NAMED_CLINICAL_SIGN_OFF', 'NO_MODEL_LICENSE_APPROVED'] },
      candidates, benchmark: s.benchmark, abstention: s.abstain, safe_fallback: s.fallback, measurement_method: s.measure, implemented_baseline: s.implemented, measured_on_validation: s.measured ? measuredFor(s.measured, report) : null, registry_digest: regDigest, approvals_all_false: candidates.every((c) => c.approved === false) };
    files[`${id}.json`] = JSON.stringify(spec, null, 1) + '\n';
  }
  return { files, doc: renderDoc(files, registry, report) };
}

const lr = (m) => `${m.level}${m.categories.length ? ` [${m.categories.join(', ')}]` : ''}`;
function renderDoc(files, registry, report) {
  const specs = Object.values(files).map((f) => JSON.parse(f)), M = registry.models, c = (f) => M.filter(f).length;
  const L = [`# **${BANNER}**`, '', '# NEXA S8.0 — NEXA Core phase 3: component specifications', '', 'Branch `local/nexa-s80-core-phase3`. Generated by `node core/components/specs/build-specs.mjs --write` from `specs-data.mjs`, `core/training/model-registry.json` and the validation dev report; do not edit by hand. **Nothing here approves a model, a license or a rollout.** Every candidate is an unapproved research candidate (all approval flags false; the license gate still refuses all of them); every component is `NOT_READY` (synthetic evidence can reach at most `SHADOW_ONLY`). License facts come from official pages read through a summarizing fetch tool (HF cards, raw GitHub LICENSE files, mistral.ai MRL, Meta redirect chain); a human must re-read each text before any decision. Hardware numbers are formula estimates, not measurements.', '',
    '## Registry statistics', '', `* Entries: **${M.length}** (${c((m) => m.kind === 'model')} models, ${c((m) => m.kind === 'runtime_library')} runtime/code repos). \`VERIFIED_OFFICIAL\`: **${c((m) => m.verification_status === 'VERIFIED_OFFICIAL')}**; \`UNVERIFIED\`: **${c((m) => m.verification_status === 'UNVERIFIED')}**. Approved: **0** (flags false everywhere).`,
    `* License risk: low ${c((m) => m.license_risk.level === 'low')}, medium ${c((m) => m.license_risk.level === 'medium')}, high ${c((m) => m.license_risk.level === 'high')}, blocked ${c((m) => m.license_risk.level === 'blocked')}, unknown ${c((m) => m.license_risk.level === 'unknown')}.`,
    `* **AUP restricts medical/clinical use (verified from the official policy text): ${c((m) => m.license_risk.aup_restricts_medical === 'yes')}** — ${M.filter((m) => m.license_risk.aup_restricts_medical === 'yes').map((m) => m.id).join(', ')}. Card-level clinical-use caveat only: ${c((m) => m.license_risk.aup_restricts_medical === 'card_caveat_only')} (${M.filter((m) => m.license_risk.aup_restricts_medical === 'card_caveat_only').map((m) => m.id).join(', ')}). AUP/terms **UNVERIFIED**: ${c((m) => m.license_risk.aup_restricts_medical === 'UNVERIFIED')}. Research-only/blocked: ${M.filter((m) => m.license_risk.level === 'blocked').map((m) => m.id).join(', ')}.`, '',
    '## Summary', '', '| Component | Current provider | Implemented baseline | Candidates | Readiness |', '|---|---|---|---|---|'];
  for (const s of specs) L.push(`| ${s.component} | ${s.current_provider} | ${s.implemented_baseline ?? 'none (not measurable offline)'} | ${s.candidates.length} | ${s.readiness.verdict} |`);
  for (const s of specs) {
    L.push('', `## ${s.title} (\`${s.component}\`)`, '', s.scope, '', `**Spec file:** \`core/components/specs/${s.component}.json\`. **Readiness:** ${s.readiness.verdict} (${s.readiness.reasons.join(', ')}).`, '', '### Candidates (all unapproved)', '', '| Candidate | Role | Weights license | Code license | License risk | AUP medical | Commercial / clinical terms | fp16 / 4-bit GB (formula) | pt-BR evidence | Status |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const k of s.candidates) {
      if (k.kind === 'implemented_in_repo') { L.push(`| ${k.approach} (\`${k.module}\`) | implemented baseline | own code | own code | n/a | n/a | n/a | CPU, ms-scale | synthetic-tuned only | n/a |`); continue; }
      L.push(`| ${k.registry_id} | ${k.role} | ${k.weights_license.id} | ${k.code_license.id ?? 'UNVERIFIED'} | ${lr(k.license_risk)} | ${k.license_risk.aup_restricts_medical} | ${k.commercial_clinical_terms.summary.replace(/\|/g, '/')} | ${k.hardware.fp16_gb_estimate ?? 'n/a'} / ${k.hardware.int4_gb_estimate ?? 'n/a'} | ${k.ptbr_evidence.summary.replace(/\|/g, '/')} [${k.ptbr_evidence.status}] | ${k.verification_status} |`);
    }
    L.push('', '### Benchmark definition', '', `* Primary metrics: ${s.benchmark.primary_metrics.join('; ')}.`, `* Secondary: ${s.benchmark.secondary_metrics.join('; ') || 'none'}.`, `* Dataset slice: ${s.benchmark.dataset_slice}.`, `* Seeds: split \`${s.benchmark.split_seed}\`; bootstrap: ${s.benchmark.bootstrap.method} (seed prefix \`${s.benchmark.bootstrap.seed_prefix}\`).`, `* Command: \`${s.benchmark.command}\`.`, `* Status today: ${s.benchmark.status_today}`, `* Needs: ${s.benchmark.needs}.`,
      '', '### Abstention', '', ...s.abstention.criteria.map((x) => `* ${x}`), `* Calibration: ${s.abstention.calibration}.`, `* Escalation: ${s.abstention.escalation}.`, '', `### Safe fallback\n\n${s.safe_fallback}.`, '', `### Latency / memory measurement\n\n* Latency: ${s.measurement_method.latency}.\n* Memory: ${s.measurement_method.memory}.`);
    if (s.measured_on_validation) L.push('', '### Measured on VALIDATION (synthetic, 37 records; bootstrap 95% CIs in the JSON)', '', '```json', JSON.stringify(s.measured_on_validation, null, 1), '```');
    else L.push('', '### Measured', '', 'Nothing measured (no audio, no model run).');
  }
  void report; L.push('', `**${BANNER}**`, ''); return L.join('\n');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { files, doc } = buildSpecs();
  if (process.argv.includes('--write')) { for (const [n, t] of Object.entries(files)) writeFileSync(join(here, n), t); writeFileSync(DOC, doc); process.stdout.write(`wrote ${Object.keys(files).length} spec files + docs/NEXA_S80_CORE_COMPONENTS.md\n`); }
  else process.stdout.write(`${Object.keys(files).length} specs, doc ${doc.length} chars (use --write)\n`);
}
