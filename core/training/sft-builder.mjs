// LoRA/QLoRA SFT dataset builder over the DIVERSE train/validation splits (S7.9). PREPARATION ONLY: returns strings + a report; writes nothing, trains nothing, downloads nothing.
// Gates (all fail-closed): manifest/digest verification, test split never read, synthetic-only + per-record training rights, PII re-scan of every formatted string,
// train-vs-test near-duplicate guard, optional ASR-noise augmentation from the TRAIN split only (clean gold target, noisy input).
import { CoreError, sha256, digestOf, canonicalize } from '../lib/util.mjs';
import { formatExample, SFT_TASKS } from './formatters.mjs';
import { detectPII } from '../dataset/pii.mjs';
import { issueSyntheticGrants, evaluateRights } from '../dataset/rights-gate.mjs';
import { verifyManifest, DIVERSE_SPLIT_SEED } from '../dataset/diverse-splits.mjs';
import { shingles, jaccard } from '../dataset/dedupe.mjs';
import { checkLicense } from './license-gate.mjs';
import { validateTrainingConfig } from './config.mjs';
import { BANNER } from '../schemas/manifests.mjs';

const RIGHTS_TASK = { structuring: 'structuring', medicacoes: 'medicacoes', alergias: 'alergias', hda: 'hda', antecedentes: 'antecedentes', exame_fisico: 'exame_fisico' };
const strings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

/**
 * @param {{records:object[], goldById:Map<string,object>, manifest:object, goldDigest:string, tasks?:string[], includeNoisy?:boolean, noiseLevel?:'low'|'high', now?:Date, leakThreshold?:number}} p
 * @returns {{files:Record<string,string>, report:object}}
 */
export function buildSftDataset({ records, goldById, manifest, goldDigest, tasks = ['structuring'], includeNoisy = false, noiseLevel = 'high', now = new Date('2026-06-01T00:00:00Z'), leakThreshold = 0.5 }) {
  for (const t of tasks) if (!SFT_TASKS.includes(t)) throw new CoreError('SFT_TASK_UNSUPPORTED', t);
  const mv = verifyManifest(manifest, records, goldDigest);
  if (!mv.ok) throw new CoreError('SFT_MANIFEST_INVALID', mv.reasons.slice(0, 5).join(','), { reasons: mv.reasons });
  const byId = new Map(records.map((r) => [r.record_id, r])), files = {}, rep = { tasks: {}, pii_rescan: { scanned_strings: 0, findings: 0 }, dropped: { rights: 0, not_synthetic: 0 } };
  const testRecs = manifest.splits.test.map((id) => byId.get(id)), testSh = testRecs.map((r) => shingles(r.text, 3));
  for (const task of tasks) {
    rep.tasks[task] = {};
    for (const split of ['train', 'validation']) {
      const ids = manifest.splits[split], lines = []; let noisy = 0;
      for (const id of ids) {
        const rec = byId.get(id);
        if (rec.synthetic !== true) { rep.dropped.not_synthetic++; continue; }
        const grants = issueSyntheticGrants([rec], { task: RIGHTS_TASK[task], purposes: ['training'], now });
        if (!evaluateRights(rec, { task: RIGHTS_TASK[task], purpose: 'training' }, grants, now).allowed) { rep.dropped.rights++; continue; }
        const variants = [{ rec, kind: 'clean' }];
        if (includeNoisy && split === 'train') { const g = goldById.get(id), nt = g?.noisy?.[noiseLevel]; if (nt) variants.push({ rec: { ...rec, turns: nt, text: nt.map((t) => t.text).join(' ') }, kind: `noisy_${noiseLevel}` }); }
        for (const v of variants) {
          const ex = formatExample({ split, record_digest: digestOf(rec), record: v.rec }, task, 'chat'); ex.metadata.variant = v.kind;
          // scan the real content surfaces (each turn text + every string of the assistant target); the 'speaker: ' prefixes of the prompt are format, and 'paciente: Tenho' would trip the name heuristic
          for (const s of [...(v.rec.turns ?? []).map((t) => t.text), ...strings(JSON.parse(ex.messages[2].content))]) { rep.pii_rescan.scanned_strings++; if (detectPII(s).length) rep.pii_rescan.findings++; }
          const sh = shingles(v.rec.text, 3);
          if (testSh.some((t) => jaccard(sh, t) >= leakThreshold)) throw new CoreError('SFT_TRAIN_TEST_NEAR_DUPLICATE', `${id} resembles a frozen test record`);
          if (v.kind !== 'clean') noisy++;
          lines.push(canonicalize(ex));
        }
      }
      const body = lines.length ? lines.join('\n') + '\n' : '', name = `${task}.${split}.jsonl`;
      files[name] = body; rep.tasks[task][split] = { examples: lines.length, noisy_variants: noisy, sha256: sha256(body), approx_tokens: Math.round(body.length / 4) };
    }
  }
  if (rep.pii_rescan.findings) throw new CoreError('SFT_PII_RESCAN_FAILED', `${rep.pii_rescan.findings} PII findings in formatted examples`);
  const report = { schema_version: 'nexa-core-sft-build-report-v1', banner: BANNER, status: 'NOT_CLINICALLY_VALIDATED', dataset_version: manifest.releases.at(-1).version, split_seed: manifest.seed ?? DIVERSE_SPLIT_SEED, test_split_touched: false, test_set_digest: manifest.frozen_test_set.digest, include_noisy: includeNoisy, ...rep, executes_training: false };
  return { files, report: { ...report, report_digest: digestOf(report) } };
}

/** Dry-run plan: license gate + built-report checks. Never trains, downloads or writes. */
export function planSftDryRun({ config, registry, build }) {
  const blocked = [], cv = validateTrainingConfig(config), lic = checkLicense(config, registry);
  if (!cv.ok) blocked.push(...cv.errors.map((e) => `CONFIG:${e.path}:${e.code}`));
  if (!lic.ok) blocked.push(...lic.reasons.map((r) => `LICENSE:${r}`));
  const t = build?.report?.tasks?.[config?.task];
  if (!t) blocked.push('DATASET:TASK_NOT_BUILT'); else if (!t.train?.examples) blocked.push('DATASET:EMPTY_TRAIN');
  if (build?.report?.test_split_touched !== false) blocked.push('DATASET:TEST_SPLIT_TOUCHED_OR_UNKNOWN');
  const tokens = t ? (t.train.approx_tokens ?? 0) * (config?.hyperparameters?.epochs ?? 1) : 0;
  return { ok: blocked.length === 0, blocked_reasons: blocked, banner: BANNER, plan: { executes_training: false, downloads_model: false, network: false, writes_files: false, method: config?.method, task: config?.task, model_id: config?.model?.id, train_examples: t?.train?.examples ?? 0, validation_examples: t?.validation?.examples ?? 0, approx_train_tokens_all_epochs: tokens,
    steps: ['1. verify diverse manifest + digests (verifyManifest)', '2. build chat JSONL from train/validation only (buildSftDataset); PII re-scan; train-vs-test near-dup guard', '3. license gate on the registry entry (needs a named human reviewer; none is approved)', '4. [NOT IMPLEMENTED HERE] external LoRA/QLoRA trainer', '5. [NOT IMPLEMENTED HERE] evaluate on the FROZEN test split with critical-token non-inferiority + readiness scorecard'] } };
}
