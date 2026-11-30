#!/usr/bin/env node
// Dry-run: prints the fine-tuning PLAN and the gate verdicts. It never trains, never downloads a model, never writes files, never touches the network.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLicense, loadRegistry } from './license-gate.mjs';
import { verifyDataset } from '../dataset/pipeline.mjs';
import { BANNER } from '../schemas/manifests.mjs';

/** @returns {{ok:boolean, blocked_reasons:string[], plan:object, banner:string}} */
export function planDryRun({ config, registry, datasetDir = null }) {
  const blocked = [], lic = checkLicense(config, registry);
  if (!lic.ok) blocked.push(...lic.reasons.map((r) => `LICENSE:${r}`));
  let dataset = { checked: false };
  if (datasetDir) {
    const v = verifyDataset(datasetDir);
    dataset = { checked: true, integrity_ok: v.ok };
    if (!v.ok) blocked.push(...v.reasons.map((r) => `DATASET:${r}`));
    else { dataset.train_records = v.manifest.splits.train.records; dataset.validation_records = v.manifest.splits.validation.records; dataset.synthetic = v.manifest.synthetic; dataset.overall_digest = v.manifest.overall_digest;
      if (v.manifest.splits.train.purpose !== 'training') blocked.push('DATASET:TRAIN_SPLIT_NOT_TRAINING_PURPOSE');
      if (!v.manifest.splits.train.records) blocked.push('DATASET:EMPTY_TRAIN_SPLIT'); }
  } else blocked.push('DATASET:NOT_PROVIDED');
  const plan = { executes_training: false, downloads_model: false, network: false, method: config?.method, task: config?.task, model_id: config?.model?.id,
    steps: ['1. verify dataset integrity + purpose=training (verifyDataset)', '2. format train/validation rows to ' + (config?.dataset?.format ?? '?') + ' JSONL (formatters.mjs; test split excluded)', '3. license gate on registry entry (all three flags true + named human reviewer)',
      '4. [NOT IMPLEMENTED HERE] launch external LoRA/QLoRA trainer with the validated config', '5. [NOT IMPLEMENTED HERE] evaluate candidate vs baseline with core/eval non-inferiority rule on a held-out TEST split'], hyperparameters: config?.hyperparameters, quantization: config?.quantization ?? null, dataset };
  return { ok: blocked.length === 0, blocked_reasons: blocked, plan, banner: BANNER };
}

export function main(argv, { stdout = (s) => process.stdout.write(s) } = {}) {
  const kv = {}; for (let i = 0; i < argv.length; i += 2) kv[argv[i]?.replace(/^--/, '')] = argv[i + 1];
  if (!kv.config) { stdout('usage: dry-run.mjs --config <file> [--registry <file>] [--dataset <dir>]\n'); return 2; }
  const config = JSON.parse(readFileSync(resolve(kv.config), 'utf8')), registry = loadRegistry(kv.registry ? resolve(kv.registry) : undefined);
  const r = planDryRun({ config, registry, datasetDir: kv.dataset ? resolve(kv.dataset) : null });
  stdout(`${BANNER}\nDRY RUN ONLY - no training is executed by this repository.\n${JSON.stringify(r.plan, null, 2)}\nVERDICT: ${r.ok ? 'PLAN VALID (still no training run)' : 'BLOCKED'}\n${r.blocked_reasons.map((x) => '  - ' + x).join('\n')}${r.blocked_reasons.length ? '\n' : ''}`);
  return r.ok ? 0 : 3;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
