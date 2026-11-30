import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateTrainingConfig, validateRegistry } from '../../core/training/config.mjs';
import { checkLicense, assertLicenseOk, loadRegistry, DEFAULT_REGISTRY_PATH } from '../../core/training/license-gate.mjs';
import { formatExample, formatDataset, assertTrainable } from '../../core/training/formatters.mjs';
import { planDryRun, main as dryRunMain } from '../../core/training/dry-run.mjs';
import { buildDataset, writeDataset } from '../../core/dataset/pipeline.mjs';
import { issueSyntheticGrants } from '../../core/dataset/rights-gate.mjs';
import { loadFixtures, CORE, SALT, SEED, NOW } from './helpers.mjs';

const tpl = (n) => JSON.parse(readFileSync(join(CORE, 'training', 'configs', n), 'utf8'));
const approvedRegistry = (over = {}) => ({ schema_version: 'nexa-core-model-registry-v1', note: 'TEST ONLY registry injected by tests', models: [{ id: 'test-model-approved', family: 'x', task_family: 'structuring', license_id: 'TEST-LICENSE', license_reviewed: true, commercial_use: true, fine_tuning_allowed: true, redistribution_allowed: true, reviewed_by: 'Revisor Humano de Teste', reviewed_at: '2026-05-01T00:00:00Z', license_evidence_ref: 'test://evidence', ...over }] });
const cfg = (o = {}) => ({ ...tpl('lora-sft.template.json'), model: { id: 'test-model-approved' }, ...o });

test('shipped registry: NO model approved; templates validate; gate refuses every shipped model', () => {
  const reg = loadRegistry(DEFAULT_REGISTRY_PATH); assert.equal(validateRegistry(reg).ok, true); assert.ok(reg.models.length >= 1);
  for (const m of reg.models) { assert.equal(m.license_reviewed, false, m.id); assert.equal(m.commercial_use, false); assert.equal(m.fine_tuning_allowed, false); assert.equal(m.redistribution_allowed, false); assert.equal(m.reviewed_by, null); 
    const r = checkLicense({ ...tpl('lora-sft.template.json'), model: { id: m.id } }, reg); assert.equal(r.ok, false); for (const c of ['LICENSE_NOT_REVIEWED', 'COMMERCIAL_USE_NOT_APPROVED', 'FINE_TUNING_NOT_APPROVED', 'REDISTRIBUTION_NOT_APPROVED', 'NO_NAMED_HUMAN_REVIEWER', ...(m.license_id === 'UNVERIFIED' ? ['LICENSE_ID_UNVERIFIED'] : [])]) assert.ok(r.reasons.includes(c), `${m.id} ${c}`); }
  for (const t of ['lora-sft.template.json', 'qlora-sft.template.json']) assert.equal(validateTrainingConfig(tpl(t)).ok, true, t);
  assert.equal(checkLicense(tpl('lora-sft.template.json'), reg).reasons.includes('MODEL_NOT_IN_REGISTRY'), true, 'template placeholder id is not a registry model');
});
test('license gate: passes only with all three flags + named reviewer + evidence; each omission refuses', () => {
  assert.deepEqual(checkLicense(cfg(), approvedRegistry()).reasons, []); assert.equal(assertLicenseOk(cfg(), approvedRegistry()).id, 'test-model-approved');
  for (const [patch, reason] of [[{ license_reviewed: false }, 'LICENSE_NOT_REVIEWED'], [{ commercial_use: false }, 'COMMERCIAL_USE_NOT_APPROVED'], [{ fine_tuning_allowed: false }, 'FINE_TUNING_NOT_APPROVED'], [{ redistribution_allowed: false }, 'REDISTRIBUTION_NOT_APPROVED'],
    [{ reviewed_by: null }, 'NO_NAMED_HUMAN_REVIEWER'], [{ reviewed_at: null }, 'NO_NAMED_HUMAN_REVIEWER'], [{ license_evidence_ref: null }, 'NO_LICENSE_EVIDENCE_REF'], [{ license_id: 'unverified' }, 'LICENSE_ID_UNVERIFIED']]) {
    const r = checkLicense(cfg(), approvedRegistry(patch)); assert.equal(r.ok, false, reason); assert.ok(r.reasons.includes(reason), reason); assert.throws(() => assertLicenseOk(cfg(), approvedRegistry(patch)), { code: 'LICENSE_GATE_REFUSED' });
  }
  assert.ok(checkLicense(cfg(), approvedRegistry({ commercial_use: 'true' })).reasons.some((r) => r.startsWith('REGISTRY_TYPE_BOOLEAN')), 'string "true" is not true');
  assert.deepEqual(checkLicense(cfg({ model: { id: 'other-model' } }), approvedRegistry()).reasons, ['MODEL_NOT_IN_REGISTRY']);
  const dup = approvedRegistry(); dup.models.push(dup.models[0]); assert.ok(checkLicense(cfg(), dup).reasons.some((r) => r.includes('DUPLICATE_MODEL_ID')));
  assert.ok(checkLicense({ ...cfg(), license: { commercial_use: true } }, approvedRegistry()).reasons.some((r) => r.startsWith('CONFIG_UNKNOWN_FIELD')), 'config cannot carry its own license claim');
  assert.ok(checkLicense(cfg({ method: 'qlora' }), approvedRegistry()).reasons.some((r) => r.includes('QLORA_REQUIRES_QUANTIZATION')));
  assert.ok(checkLicense(cfg({ quantization: { bits: 4, quant_type: 'nf4', double_quant: true } }), approvedRegistry()).reasons.some((r) => r.includes('LORA_FORBIDS_QUANTIZATION')));
  assert.ok(checkLicense(null, approvedRegistry()).reasons.length > 0); assert.ok(checkLicense(cfg(), { models: [] }).reasons.length > 0);
});

const built = () => buildDataset(loadFixtures(), { seed: SEED, salt: SALT, now: NOW, grants: issueSyntheticGrants(loadFixtures(), { task: 'structuring', purposes: ['training', 'evaluation'], now: NOW }) });
test('formatters: chat + instruction JSONL from train/validation rows only; labels from ground truth', () => {
  const r = built(), row = r.rows.train[0];
  const chat = formatExample(row, 'medicacoes'); assert.deepEqual(chat.messages.map((m) => m.role), ['system', 'user', 'assistant']); assert.match(chat.messages[1].content, /^(medico|paciente): /);
  const target = JSON.parse(chat.messages[2].content); assert.ok(Array.isArray(target.medicacoes) && Array.isArray(target.nao_usa)); assert.equal(chat.metadata.split, 'train'); assert.equal(chat.metadata.synthetic, true);
  const ins = formatExample(row, 'alergias', 'instruction'); assert.deepEqual(Object.keys(ins).sort(), ['input', 'instruction', 'metadata', 'output']); assert.ok(JSON.parse(ins.output).alergias.length >= 1);
  for (const t of ['hda', 'antecedentes', 'exame_fisico']) assert.ok(formatExample(row, t).messages[2].content.length > 2);
  const ds = formatDataset([...r.rows.train, ...r.rows.validation], { task: 'medicacoes' }); assert.equal(ds.count, r.rows.train.length + r.rows.validation.length); assert.equal(ds.jsonl.trim().split('\n').length, ds.count);
  assert.equal(formatDataset([], { task: 'medicacoes' }).jsonl, ''); assert.throws(() => formatExample(row, 'poesia'), { code: 'SFT_TASK_UNSUPPORTED' });
  assert.ok(!JSON.stringify(chat).includes('own-') && !JSON.stringify(chat).includes('syn-0'), 'no raw identifiers reach training text');
});
test('formatters refuse: test split, machine/physician-only labels, unlabeled, wrong shapes', () => {
  const r = built(), row = r.rows.train[0], withLabel = (s, extra = {}) => ({ ...row, record: { ...row.record, label_status: s, ...extra } });
  assert.throws(() => formatExample(r.rows.test[0] ?? { ...row, split: 'test' }, 'medicacoes'), { code: 'SPLIT_NOT_TRAINABLE' });
  assert.throws(() => formatExample({ ...row, split: 'test' }, 'medicacoes'), { code: 'SPLIT_NOT_TRAINABLE' });
  for (const s of ['machine_generated', 'physician_corrected']) assert.throws(() => assertTrainable(withLabel(s)), { code: 'LABEL_NOT_TRAINABLE' });
  assert.doesNotThrow(() => assertTrainable(withLabel('human_core_reviewed')));
  assert.throws(() => assertTrainable(withLabel('synthetic_ground_truth', { synthetic: false })), { code: 'SYNTHETIC_LABEL_ON_NON_SYNTHETIC' });
  const { labels, ...noLabels } = row.record; assert.throws(() => assertTrainable({ ...row, record: noLabels }), { code: 'NO_LABELS' });
  assert.throws(() => assertTrainable(row.record), { code: 'NOT_A_DATASET_ROW' }); assert.throws(() => assertTrainable(null), { code: 'NOT_A_DATASET_ROW' });
  assert.throws(() => formatDataset([row, withLabel('machine_generated')], { task: 'medicacoes' }), { code: 'LABEL_NOT_TRAINABLE' }, 'one bad row fails the whole batch');
});
test('dry-run: blocked by license by default; valid plan only with approved registry + verified training dataset; writes nothing', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'core-train-')), 'ds'); writeDataset(dir, built());
  const reg = loadRegistry(), blocked = planDryRun({ config: { ...tpl('lora-sft.template.json'), model: { id: 'open-llm-7b-candidate' } }, registry: reg, datasetDir: dir });
  assert.equal(blocked.ok, false); assert.ok(blocked.blocked_reasons.includes('LICENSE:LICENSE_NOT_REVIEWED')); assert.equal(blocked.plan.executes_training, false); assert.equal(blocked.plan.downloads_model, false); assert.equal(blocked.plan.network, false); assert.equal(blocked.banner, 'SYNTHETIC — NOT CLINICALLY VALIDATED');
  const ok = planDryRun({ config: cfg(), registry: approvedRegistry(), datasetDir: dir }); assert.equal(ok.ok, true, ok.blocked_reasons.join()); assert.equal(ok.plan.dataset.synthetic, true); assert.ok(ok.plan.dataset.train_records > 0); assert.equal(ok.plan.executes_training, false);
  assert.ok(planDryRun({ config: cfg(), registry: approvedRegistry() }).blocked_reasons.includes('DATASET:NOT_PROVIDED'));
  const missing = planDryRun({ config: cfg(), registry: approvedRegistry(), datasetDir: join(tmpdir(), 'nope-core-ds') }); assert.equal(missing.ok, false);
  const before = readdirSync(dir).sort(); planDryRun({ config: cfg(), registry: approvedRegistry(), datasetDir: dir }); assert.deepEqual(readdirSync(dir).sort(), before);
  let out = ''; const code = dryRunMain(['--config', join(CORE, 'training', 'configs', 'lora-sft.template.json'), '--dataset', dir], { stdout: (s) => (out += s) });
  assert.equal(code, 3); assert.match(out, /DRY RUN ONLY/); assert.match(out, /VERDICT: BLOCKED/); assert.match(out, /SYNTHETIC — NOT CLINICALLY VALIDATED/);
  assert.equal(dryRunMain([], { stdout: () => {} }), 2);
});
