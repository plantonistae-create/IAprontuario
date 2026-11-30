import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadRegistry, checkLicense, assertLicenseOk, DEFAULT_REGISTRY_PATH } from '../../core/training/license-gate.mjs';
import { validateRegistry, validateTrainingConfig } from '../../core/training/config.mjs';
import { buildSftDataset, planSftDryRun } from '../../core/training/sft-builder.mjs';
import { formatExample, SFT_TASKS } from '../../core/training/formatters.mjs';
import { loadDiverse, DIVERSE_DIR } from '../../core/fixtures/diverse/load.mjs';
import { createRelease, verifyManifest } from '../../core/dataset/diverse-splits.mjs';
import { digestOf, parseJsonl } from '../../core/lib/util.mjs';
import { detectPII } from '../../core/dataset/pii.mjs';
import { CORE } from './helpers.mjs';

const REG = loadRegistry(DEFAULT_REGISTRY_PATH), D = loadDiverse(), M = JSON.parse(readFileSync(join(DIVERSE_DIR, 'splits-manifest.json'), 'utf8')), goldDigest = digestOf(D.gold);
const tpl = (f) => JSON.parse(readFileSync(join(CORE, 'training', 'configs', f), 'utf8'));
const cfgFor = (id, f = 'lora-sft.diverse.template.json') => ({ ...tpl(f), model: { id } });

test('model registry: real candidates from official sources, retrieval date, verification status, nothing approved', () => {
  assert.equal(validateRegistry(REG).ok, true); const ms = REG.models;
  const ver = ms.filter((m) => m.verification_status === 'VERIFIED_OFFICIAL'), unv = ms.filter((m) => m.verification_status === 'UNVERIFIED');
  assert.equal(ver.length, 27); assert.equal(unv.length, 6); assert.equal(ms.length, 33); /* S8.0: 8 entries added (7 VERIFIED_OFFICIAL, MedGemma UNVERIFIED) */ assert.equal(new Set(ms.map((m) => m.id)).size, ms.length);
  for (const m of ms) { assert.ok(['VERIFIED_OFFICIAL', 'UNVERIFIED'].includes(m.verification_status), m.id); assert.equal(m.license_reviewed, false, m.id); assert.equal(m.commercial_use, false); assert.equal(m.fine_tuning_allowed, false); assert.equal(m.redistribution_allowed, false); assert.equal(m.reviewed_by, null); assert.equal(m.reviewed_at, null); assert.equal(m.license_evidence_ref, null); }
  for (const m of ver) { assert.match(m.source_url, /^https:\/\/(?:huggingface\.co\/[\w.-]+\/[\w.-]+|raw\.githubusercontent\.com\/.+\/LICENSE)$/, m.id); assert.ok(['2026-11-29', '2026-11-30'].includes(m.retrieved_at), m.id); assert.ok(m.license_facts && m.license_facts.license_name && m.license_id !== 'UNVERIFIED', m.id); assert.ok(m.license_facts.rights_basis.length > 10); }
  for (const m of unv) { assert.ok(m.retrieved_at === null || m.id === 'google/medgemma-4b-it', m.id); assert.ok(Object.values(m.license_facts).filter((v) => v === 'UNVERIFIED').length >= 3 || m.license_facts.license_name.startsWith('CONFLICT'), m.id); }
  for (const f of ['license_name', 'spdx', 'commercial_use', 'finetune_allowed', 'redistribution_of_derivatives', 'gated_access', 'acceptable_use_policy_notes']) assert.ok(f in ms[0].license_facts, f);
  const fam = (f) => ms.filter((m) => m.family === f); assert.ok(fam('asr').length >= 6 && fam('diarization').length >= 2 && fam('decoder-llm').length >= 10);
  for (const id of ['openai/whisper-large-v3', 'openai/whisper-large-v3-turbo', 'pyannote/speaker-diarization-community-1', 'Qwen/Qwen3-8B', 'google/gemma-4-E4B-it', 'google/gemma-3-4b-it', 'meta-llama/Llama-3.1-8B-Instruct', 'mistralai/Mistral-Small-24B-Instruct-2501', 'TucanoBR/Tucano-2b4-Instruct']) assert.ok(ms.some((m) => m.id === id), id);
});
test('model registry: specific license facts (official cards) and conflicts with docs/research reconciled', () => {
  const g = (id) => REG.models.find((m) => m.id === id);
  assert.equal(g('openai/whisper-large-v3').license_id, 'apache-2.0', 'research note said MIT; the official card says apache-2.0'); assert.equal(g('openai/whisper-large-v3-turbo').license_id, 'mit');
  assert.equal(g('nvidia/parakeet-tdt-0.6b-v3').license_id, 'cc-by-4.0'); assert.equal(g('pyannote/speaker-diarization-community-1').license_facts.gated_access, 'yes'); assert.equal(g('pyannote/speaker-diarization-3.1').license_id, 'mit');
  assert.equal(g('meta-llama/Llama-3.1-8B-Instruct').license_facts.commercial_use, 'conditional'); assert.match(g('meta-llama/Llama-3.1-8B-Instruct').license_facts.acceptable_use_policy_notes, /700M/); assert.equal(g('meta-llama/Llama-3.1-8B-Instruct').license_facts.gated_access, 'yes');
  assert.equal(g('mistralai/Ministral-8B-Instruct-2410').license_facts.commercial_use, 'no'); assert.equal(g('google/gemma-3-4b-it').license_facts.commercial_use, 'UNVERIFIED', 'terms text not read from an official page');
  assert.equal(g('recogna-nlp/bode-7b-alpaca-pt-br').verification_status, 'UNVERIFIED'); assert.match(g('recogna-nlp/bode-7b-alpaca-pt-br').license_facts.license_name, /CONFLICT/); assert.equal(g('maritaca/sabia-3').source_url, null);
  for (const m of REG.models.filter((x) => x.params_b)) assert.equal(m.quantized_4bit_gb_estimate, Math.round((m.params_b * 0.55 + 1.0) * 10) / 10, m.id);
  assert.match(REG.note, /NO model is approved/);
});
test('license gate keeps refusing EVERY registry model (nothing human-approved), with explicit reasons', () => {
  for (const m of REG.models) { const r = checkLicense(cfgFor(m.id), REG); assert.equal(r.ok, false, m.id); for (const c of ['LICENSE_NOT_REVIEWED', 'COMMERCIAL_USE_NOT_APPROVED', 'FINE_TUNING_NOT_APPROVED', 'REDISTRIBUTION_NOT_APPROVED', 'NO_NAMED_HUMAN_REVIEWER', 'NO_LICENSE_EVIDENCE_REF']) assert.ok(r.reasons.includes(c), `${m.id} ${c}`); assert.throws(() => assertLicenseOk(cfgFor(m.id, 'qlora-sft.diverse.template.json'), REG), { code: 'LICENSE_GATE_REFUSED' }); }
  // a VERIFIED_OFFICIAL license fact is NOT an approval: even with a permissive SPDX the gate refuses
  const qwen = REG.models.find((m) => m.id === 'Qwen/Qwen3-8B'); assert.equal(qwen.verification_status, 'VERIFIED_OFFICIAL'); assert.equal(qwen.license_facts.commercial_use, 'yes'); assert.equal(checkLicense(cfgFor(qwen.id), REG).ok, false);
  // gate is not fooled by license_facts / verification_status / string approvals
  const forge = (patch) => ({ ...REG, models: REG.models.map((m) => (m.id === qwen.id ? { ...m, ...patch } : m)) });
  assert.equal(checkLicense(cfgFor(qwen.id), forge({ verification_status: 'VERIFIED_OFFICIAL', license_facts: { ...qwen.license_facts, commercial_use: 'yes' } })).ok, false);
  assert.equal(validateRegistry(forge({ commercial_use: 'true' })).ok, false); assert.equal(checkLicense(cfgFor(qwen.id), forge({ commercial_use: 'true', license_reviewed: 'true' })).ok, false);
  assert.equal(validateRegistry(forge({ approved: true })).ok, false, 'unknown fields rejected'); assert.equal(validateRegistry(forge({ verification_status: 'APPROVED' })).ok, false); assert.equal(validateRegistry(forge({ license_facts: { ...qwen.license_facts, commercial_use: 'maybe' } })).ok, false);
  // only a complete human review turns it on
  const reviewed = forge({ license_reviewed: true, commercial_use: true, fine_tuning_allowed: true, redistribution_allowed: true, reviewed_by: 'Revisor Humano de Teste', reviewed_at: '2026-11-30T00:00:00Z', license_evidence_ref: 'test://evidence' }); assert.equal(checkLicense(cfgFor(qwen.id), reviewed).ok, true);
  assert.equal(checkLicense(cfgFor(qwen.id), forge({ license_reviewed: true, commercial_use: true, fine_tuning_allowed: true, redistribution_allowed: true })).ok, false, 'no named reviewer => refused');
  assert.equal(checkLicense(cfgFor('Qwen/Qwen3-9999'), REG).reasons[0], 'MODEL_NOT_IN_REGISTRY');
  for (const f of ['lora-sft.diverse.template.json', 'qlora-sft.diverse.template.json']) assert.equal(validateTrainingConfig(tpl(f)).ok, true, f);
});
test('SFT builder: chat JSONL from diverse train/validation only; test split never touched; PII re-scan clean; deterministic', () => {
  const b = buildSftDataset({ records: D.records, goldById: D.goldById, manifest: M, goldDigest, tasks: ['structuring', 'medicacoes'], includeNoisy: true }), r = b.report;
  assert.equal(r.test_split_touched, false); assert.equal(r.test_set_digest, M.frozen_test_set.digest); assert.equal(r.pii_rescan.findings, 0); assert.ok(r.pii_rescan.scanned_strings > 1000); assert.equal(r.executes_training, false); assert.equal(r.status, 'NOT_CLINICALLY_VALIDATED'); assert.equal(r.dataset_version, '1.0.0');
  const testIds = new Set(M.splits.test), byDigest = new Map(D.records.map((x) => [digestOf(x), x]));
  for (const task of ['structuring', 'medicacoes']) for (const split of ['train', 'validation']) {
    const rows = parseJsonl(b.files[`${task}.${split}.jsonl`]); assert.equal(rows.length, r.tasks[task][split].examples); assert.ok(rows.length > 0);
    for (const row of rows) { assert.deepEqual(row.messages.map((m) => m.role), ['system', 'user', 'assistant']); assert.equal(row.metadata.split, split); assert.ok(!testIds.has([...byDigest].find(([d]) => d === row.metadata.record_digest)?.[1].record_id), 'test record leaked'); assert.ok(byDigest.has(row.metadata.record_digest)); for (const line of row.messages[1].content.split('\n')) assert.deepEqual(detectPII(line.slice(line.indexOf(': ') + 2)), []); JSON.parse(row.messages[2].content); }
  }
  assert.equal(r.tasks.structuring.train.examples, M.splits.train.length * 2, 'clean + noisy-high variant per train record'); assert.equal(r.tasks.structuring.validation.examples, M.splits.validation.length, 'validation is never augmented');
  assert.equal(r.tasks.structuring.train.noisy_variants, M.splits.train.length);
  const noisy = parseJsonl(b.files['structuring.train.jsonl']).filter((x) => x.metadata.variant === 'noisy_high'); assert.equal(noisy.length, M.splits.train.length);
  // noisy input but CLEAN gold target
  const n0 = noisy[0], rec = byDigest.get(n0.metadata.record_digest); assert.deepEqual(JSON.parse(n0.messages[2].content).medicacoes, rec.labels.medicacoes); assert.notEqual(n0.messages[1].content, rec.turns.map((t) => `${t.speaker}: ${t.text}`).join('\n'));
  assert.deepEqual(buildSftDataset({ records: D.records, goldById: D.goldById, manifest: M, goldDigest, tasks: ['structuring', 'medicacoes'], includeNoisy: true }).files, b.files);
  assert.ok(!/own-div|enc-div|grp-div|div-0/.test(JSON.stringify(b.files)), 'no raw identifiers in training text'); assert.ok(SFT_TASKS.includes('structuring'));
  assert.deepEqual(Object.keys(JSON.parse(parseJsonl(b.files['structuring.train.jsonl'])[0].messages[2].content)).sort(), ['alergias', 'antecedentes', 'exame_fisico', 'exames_solicitados', 'hda', 'medicacoes', 'nao_usa', 'prescricao', 'queixa_principal']);
});
test('SFT builder: fail-closed gates (manifest tamper, test-in-train, near-duplicate of test, PII, unsupported task, non-trainable labels)', () => {
  const base = { records: D.records, goldById: D.goldById, manifest: M, goldDigest };
  assert.throws(() => buildSftDataset({ ...base, goldDigest: 'e'.repeat(64) }), { code: 'SFT_MANIFEST_INVALID' }); const moved = structuredClone(M); moved.splits.train.push(moved.splits.test.pop()); assert.throws(() => buildSftDataset({ ...base, manifest: moved }), { code: 'SFT_MANIFEST_INVALID' });
  assert.throws(() => buildSftDataset({ ...base, tasks: ['poesia'] }), { code: 'SFT_TASK_UNSUPPORTED' });
  // a train record that is a near-copy of a test record (cannot happen via the splitter; simulate a forged manifest-consistent set)
  const testRec = D.records.find((r) => r.record_id === M.splits.test[0]), trainId = M.splits.train[0], recs = D.records.map((r) => (r.record_id === trainId ? { ...testRec, record_id: r.record_id, owner: r.owner, encounter: r.encounter, group_id: r.group_id } : r));
  const rel = createRelease(null, { version: '1.0.0', records: recs, byId: M.splits, goldDigest }), forgedM = { ...M, releases: [rel], frozen_test_set: { ...M.frozen_test_set, digest: rel.content.test } };
  assert.equal(verifyManifest(forgedM, recs, goldDigest).ok, true, 'self-consistent manifest over the contaminated records');
  assert.throws(() => buildSftDataset({ ...base, records: recs, manifest: forgedM }), { code: 'SFT_TRAIN_TEST_NEAR_DUPLICATE' });
  const piiRecs = D.records.map((r) => (r.record_id === trainId ? { ...r, turns: [...r.turns, { speaker: 'paciente', text: 'Meu CPF é 529.982.247-25.' }], text: r.text + ' Meu CPF é 529.982.247-25.' } : r));
  assert.throws(() => buildSftDataset({ ...base, records: piiRecs }), { code: 'SFT_MANIFEST_INVALID' }, 'tampering with the content is caught by the pinned digests before PII');
  const rel2 = createRelease(null, { version: '1.0.0', records: piiRecs, byId: M.splits, goldDigest }), piiM = { ...M, releases: [rel2], frozen_test_set: { ...M.frozen_test_set, digest: rel2.content.test } };
  assert.throws(() => buildSftDataset({ ...base, records: piiRecs, manifest: piiM }), { code: 'SFT_PII_RESCAN_FAILED' });
  assert.throws(() => formatExample({ split: 'test', record_digest: 'x', record: D.records[0] }, 'structuring'), { code: 'SPLIT_NOT_TRAINABLE' }); assert.throws(() => formatExample({ split: 'train', record_digest: 'x', record: { ...D.records[0], label_status: 'machine_generated' } }, 'structuring'), { code: 'LABEL_NOT_TRAINABLE' });
});
test('SFT dry-run: blocked by the license gate for every registry model; reports counts; never trains or writes', () => {
  const b = buildSftDataset({ records: D.records, goldById: D.goldById, manifest: M, goldDigest, tasks: ['structuring'] });
  for (const m of REG.models.filter((x) => x.family === 'decoder-llm')) { const p = planSftDryRun({ config: cfgFor(m.id), registry: REG, build: b }); assert.equal(p.ok, false, m.id); assert.ok(p.blocked_reasons.includes('LICENSE:LICENSE_NOT_REVIEWED'), m.id); }
  const p = planSftDryRun({ config: cfgFor('Qwen/Qwen3-8B', 'qlora-sft.diverse.template.json'), registry: REG, build: b }); assert.equal(p.plan.executes_training, false); assert.equal(p.plan.downloads_model, false); assert.equal(p.plan.network, false); assert.equal(p.plan.writes_files, false); assert.equal(p.plan.train_examples, M.splits.train.length); assert.ok(p.plan.approx_train_tokens_all_epochs > 10000); assert.match(p.banner, /SYNTHETIC/);
  // with a (test-only) approved registry the plan is valid, but still executes nothing
  const ap = { ...REG, models: REG.models.map((m) => (m.id === 'Qwen/Qwen3-8B' ? { ...m, license_reviewed: true, commercial_use: true, fine_tuning_allowed: true, redistribution_allowed: true, reviewed_by: 'Revisor Humano de Teste', reviewed_at: '2026-11-30T00:00:00Z', license_evidence_ref: 'test://evidence' } : m)) };
  const ok = planSftDryRun({ config: cfgFor('Qwen/Qwen3-8B'), registry: ap, build: b }); assert.deepEqual(ok.blocked_reasons, []); assert.equal(ok.ok, true); assert.equal(ok.plan.executes_training, false);
  assert.ok(planSftDryRun({ config: { ...cfgFor('Qwen/Qwen3-8B'), task: 'medicacoes' }, registry: ap, build: b }).blocked_reasons.includes('DATASET:TASK_NOT_BUILT')); assert.ok(planSftDryRun({ config: cfgFor('Qwen/Qwen3-8B'), registry: ap, build: null }).blocked_reasons.includes('DATASET:TASK_NOT_BUILT'));
  assert.ok(planSftDryRun({ config: cfgFor('Qwen/Qwen3-8B'), registry: ap, build: { ...b, report: { ...b.report, test_split_touched: true } } }).blocked_reasons.includes('DATASET:TEST_SPLIT_TOUCHED_OR_UNKNOWN'));
  assert.ok(planSftDryRun({ config: { ...cfgFor('Qwen/Qwen3-8B'), method: 'lora', quantization: { bits: 4, quant_type: 'nf4', double_quant: true } }, registry: ap, build: b }).blocked_reasons.some((x) => x.startsWith('CONFIG:')));
});
