import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CORE } from './helpers.mjs';
import { loadRegistry, checkLicense } from '../../core/training/license-gate.mjs';
import { validateRegistry, RISK_LEVELS, AUP_MEDICAL } from '../../core/training/config.mjs';
import { COMPONENT_SPEC_IDS, SPECS } from '../../core/components/specs/specs-data.mjs';
import { buildSpecs } from '../../core/components/specs/build-specs.mjs';

const reg = loadRegistry(), M = reg.models, byId = new Map(M.map((m) => [m.id, m]));
const specDir = join(CORE, 'components', 'specs');

test('registry S8.0: schema-valid, 33 entries, every approval flag false, gate refuses every entry', () => {
  assert.deepEqual(validateRegistry(reg), { ok: true, errors: [] }.ok ? validateRegistry(reg) : null); assert.equal(validateRegistry(reg).ok, true); assert.equal(M.length, 33);
  for (const m of M) { assert.equal(m.license_reviewed, false, m.id); assert.equal(m.commercial_use, false, m.id); assert.equal(m.fine_tuning_allowed, false, m.id); assert.equal(m.redistribution_allowed, false, m.id); assert.equal(m.reviewed_by, null); assert.equal(m.license_evidence_ref, null); }
  const cfg = { schema_version: 'nexa-core-training-config-v1', method: 'lora', task: 'structuring', model: { id: 'x' }, dataset: { dir: 'd', format: 'chat', train_split: 'train', eval_split: 'validation' }, hyperparameters: { lora_r: 8, lora_alpha: 16, lora_dropout: 0.05, target_modules: ['q_proj'], learning_rate: 0.0002, epochs: 1, per_device_batch_size: 1, gradient_accumulation_steps: 1, max_seq_len: 512, seed: 1 }, quantization: null, output_dir: 'o' };
  for (const m of M) { const r = checkLicense({ ...cfg, model: { id: m.id } }, reg); assert.equal(r.ok, false, m.id); assert.ok(r.reasons.includes('LICENSE_NOT_REVIEWED'), m.id); }
});
test('registry S8.0: every entry carries license-risk, weights/code/dependency/commercial-clinical facts, hardware formula estimates and pt-BR evidence; status is two-valued', () => {
  for (const m of M) {
    assert.ok(RISK_LEVELS.includes(m.license_risk.level), m.id); assert.ok(AUP_MEDICAL.includes(m.license_risk.aup_restricts_medical), m.id); assert.ok(Array.isArray(m.component_ids) && m.component_ids.length, m.id);
    assert.ok(m.weights_license && m.code_license && Array.isArray(m.dependency_licenses) && m.commercial_clinical_terms && m.ptbr_evidence && m.hardware_basis, m.id);
    assert.ok(['VERIFIED_OFFICIAL', 'UNVERIFIED'].includes(m.verification_status)); if (m.verification_status === 'VERIFIED_OFFICIAL') assert.ok(m.source_url && m.retrieved_at, m.id);
    if (m.params_b) { assert.equal(m.fp16_gb_estimate, +(m.params_b * 2 * 1.1).toFixed(1)); assert.ok(m.fp16_gb_estimate > 0 && m.quantized_4bit_gb_estimate > 0, m.id); } else assert.equal(m.fp16_gb_estimate, null);
    if (m.code_license.status === 'VERIFIED_OFFICIAL') assert.match(m.code_license.source_url, /^https:\/\/raw\.githubusercontent\.com\//);
  }
});
test('registry S8.0: AUP-medical and research-only flags are present where official text was read; unread terms stay UNVERIFIED (never silently "no restriction")', () => {
  assert.equal(byId.get('meta-llama/Llama-3.1-8B-Instruct').license_risk.aup_restricts_medical, 'yes'); assert.ok(byId.get('meta-llama/Llama-3.1-8B-Instruct').license_risk.categories.includes('aup_medical_restriction'));
  assert.equal(byId.get('mistralai/Ministral-8B-Instruct-2410').license_risk.level, 'blocked'); assert.ok(byId.get('mistralai/Ministral-8B-Instruct-2410').license_risk.categories.includes('research_only'));
  assert.equal(byId.get('google/medgemma-4b-it').license_risk.aup_restricts_medical, 'card_caveat_only'); assert.equal(byId.get('google/medgemma-4b-it').verification_status, 'UNVERIFIED');
  assert.equal(byId.get('google/gemma-3-4b-it').license_risk.aup_restricts_medical, 'UNVERIFIED'); assert.ok(byId.get('google/gemma-3-4b-it').license_risk.categories.includes('terms_not_read'));
  assert.equal(M.filter((m) => m.license_risk.aup_restricts_medical === 'yes').length, 1);
  for (const m of M) if (m.license_risk.level === 'low') assert.ok(!m.license_risk.categories.some((c) => ['research_only', 'aup_medical_restriction', 'terms_not_read'].includes(c)), m.id);
  const stats = { verified: M.filter((m) => m.verification_status === 'VERIFIED_OFFICIAL').length, unverified: M.filter((m) => m.verification_status === 'UNVERIFIED').length }; assert.deepEqual(stats, { verified: 27, unverified: 6 });
});
test('component specs: 11 files, in sync with a fresh deterministic rebuild, registry-linked, nothing approved, every component NOT_READY', () => {
  const { files, doc } = buildSpecs({ report: undefined }); assert.deepEqual(Object.keys(files).sort(), COMPONENT_SPEC_IDS.map((c) => `${c}.json`).sort());
  for (const [name, text] of Object.entries(files)) {
    assert.ok(existsSync(join(specDir, name)), name); assert.equal(readFileSync(join(specDir, name), 'utf8'), text, `${name} is stale: run node core/components/specs/build-specs.mjs --write`);
    const s = JSON.parse(text); assert.equal(s.readiness.verdict, 'NOT_READY'); assert.equal(s.approvals_all_false, true); assert.equal(s.banner, 'SYNTHETIC — NOT CLINICALLY VALIDATED'); assert.ok(s.benchmark.primary_metrics.length && s.benchmark.bootstrap.seed_prefix && s.benchmark.split_seed && s.benchmark.dataset_slice);
    assert.ok(s.abstention.criteria.length && s.safe_fallback && s.measurement_method.latency && s.measurement_method.memory);
    for (const c of s.candidates) { assert.equal(c.approved, false); if (c.registry_id) { assert.ok(byId.has(c.registry_id)); assert.ok(c.license_risk && c.weights_license && c.hardware && c.ptbr_evidence); assert.equal(c.approval_flags.license_reviewed, false); } }
  }
  assert.equal(readFileSync(join(CORE, '..', 'docs', 'NEXA_S80_CORE_COMPONENTS.md'), 'utf8'), doc, 'docs/NEXA_S80_CORE_COMPONENTS.md is stale'); assert.match(doc, /^# \*\*SYNTHETIC — NOT CLINICALLY VALIDATED\*\*/);
});
test('specs: ASR is honestly "not measurable"; every candidate id used by a spec exists in the registry; restricted candidates are labelled as such', () => {
  const asr = JSON.parse(readFileSync(join(specDir, 'asr.json'), 'utf8')); assert.equal(asr.measured_on_validation, null); assert.match(asr.benchmark.status_today, /NOT MEASURABLE/);
  for (const id of COMPONENT_SPEC_IDS) for (const c of SPECS[id].candidates) if (c.registry_id) assert.ok(byId.has(c.registry_id), `${id}: ${c.registry_id}`);
  const st = JSON.parse(readFileSync(join(specDir, 'clinical_structuring.json'), 'utf8')); for (const c of st.candidates.filter((x) => x.role === 'restricted_candidate')) assert.ok(['high', 'blocked'].includes(c.license_risk.level), c.registry_id);
});
