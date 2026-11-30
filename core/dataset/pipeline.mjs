// Dataset pipeline: validate -> PII -> dedupe -> group-aware split -> rights gate -> manifest + quality report.
// Pure build (buildDataset) + explicit-directory writer (writeDataset) + verifier (verifyDataset). No network. Reproducible given seed + salt.
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { CoreError, sha256, canonicalize, digestOf, toJsonl, parseJsonl } from '../lib/util.mjs';
import { validateCaptureRecord } from '../schemas/capture-record.mjs';
import { validateDatasetManifest, validateIntegrityManifest, overallDigest, BANNER, QualityReportSchema } from '../schemas/manifests.mjs';
import { validate } from '../schemas/engine.mjs';
import { scanRecord } from './pii.mjs';
import { dedupe } from './dedupe.mjs';
import { assignSplits, findLeakage, SPLITS, DEFAULT_RATIOS } from './split.mjs';
import { evaluateRights } from './rights-gate.mjs';
import { extractCritical, CATEGORIES } from '../lexicon/critical.mjs';

export const PIPELINE_VERSION = 'nexa-core-dataset-pipeline-s78.1';
export const SPLIT_PURPOSE = { train: 'training', validation: 'training', test: 'evaluation' };
const pseudo = (salt, kind, v) => sha256(`${salt}|${kind}|${v}`).slice(0, 32);

/**
 * @param {unknown[]} raw parsed input records (untrusted)
 * @param {{seed:string, salt:string, task?:string, grants?:object[], now?:Date, ratios?:object, threshold?:number, requireSynthetic?:boolean, datasetVersion?:string, generatedAt?:string|null}} opts
 */
export function buildDataset(raw, opts) {
  const { seed, salt, task = 'structuring', grants = [], now = new Date(), ratios = DEFAULT_RATIOS, threshold = 0.8, requireSynthetic = true, datasetVersion = 'dev', generatedAt = null } = opts;
  if (typeof salt !== 'string' || salt.length < 16) throw new CoreError('PIPELINE_SALT_REQUIRED', 'salt must be a string of >= 16 chars');
  const quarantine = [], qcount = {}, bump = (code) => { qcount[code] = (qcount[code] ?? 0) + 1; };
  const q = (line, rec, ...reasons) => { for (const r of reasons) bump(r.code); quarantine.push({ line, record_ref: typeof rec?.record_id === 'string' ? pseudo(salt, 'record', rec.record_id) : null, reasons }); };

  // 1. validate (+ synthetic gate, unique ids)
  const valid = [], ids = new Set();
  raw.forEach((rec, i) => {
    const v = validateCaptureRecord(rec);
    if (!v.ok) return q(i + 1, rec, { code: 'SCHEMA_INVALID', detail: [...new Set(v.errors.map((e) => `${e.path}:${e.code}`))].slice(0, 10).join(',') });
    if (requireSynthetic && rec.synthetic !== true) return q(i + 1, rec, { code: 'NOT_SYNTHETIC', detail: '' });
    if (ids.has(rec.record_id)) return q(i + 1, rec, { code: 'DUPLICATE_RECORD_ID', detail: '' });
    ids.add(rec.record_id); valid.push({ rec, line: i + 1 });
  });
  // 2. PII (paths and types only; matched text is never stored)
  const clean = [];
  for (const { rec, line } of valid) {
    const f = scanRecord(rec);
    if (f.length) q(line, rec, { code: 'PII_DETECTED', detail: [...new Set(f.map((x) => `${x.path}:${x.type}`))].slice(0, 10).join(',') }); else clean.push({ rec, line });
  }
  // 3. dedupe (exact dropped; near-dups clustered, never split apart)
  const lineOf = new Map(clean.map((c) => [c.rec.record_id, c.line]));
  const dd = dedupe(clean.map((c) => c.rec), { threshold });
  for (const e of dd.exact) q(lineOf.get(e.record_id), { record_id: e.record_id }, { code: 'DUPLICATE_EXACT', detail: `of:${pseudo(salt, 'record', e.duplicate_of)}` });
  // 4. split by protected group (+ near-dup components)
  const splitOf = assignSplits(dd.kept, { seed, salt, ratios, nearDupPairs: dd.pairs });
  // 5. rights gate per split purpose (training != evaluation); machine-generated labels never train
  const rows = { train: [], validation: [], test: [] }, groups = { train: new Set(), validation: new Set(), test: new Set() };
  let rightsBlocked = 0;
  for (const rec of dd.kept) {
    const split = splitOf.get(rec.record_id), purpose = SPLIT_PURPOSE[split], reasons = [];
    if (purpose === 'training' && rec.label_status === 'machine_generated') reasons.push('LABEL_MACHINE_GENERATED');
    const r = evaluateRights(rec, { task, purpose }, grants, now);
    if (!r.allowed) reasons.push(...r.reasons);
    if (reasons.length) { rightsBlocked++; q(lineOf.get(rec.record_id), rec, { code: 'RIGHTS_BLOCKED', detail: `${split}:${reasons.join(',')}` }); continue; }
    const out = { ...structuredClone(rec), record_id: pseudo(salt, 'record', rec.record_id), owner: pseudo(salt, 'owner', rec.owner), encounter: pseudo(salt, 'encounter', rec.encounter), group_id: pseudo(salt, 'group', rec.group_id) };
    rows[split].push({ schema_version: 'nexa-core-dataset-row-v1', split, record_digest: digestOf(rec), record: out });
    groups[split].add(out.group_id);
  }
  for (const s of SPLITS) rows[s].sort((a, b) => (a.record.record_id < b.record.record_id ? -1 : 1));
  const leaks = findLeakage(SPLITS.flatMap((s) => rows[s].map((r) => ({ group_id: r.record.group_id, split: s }))));
  if (leaks.length) throw new CoreError('SPLIT_LEAKAGE', 'group present in multiple splits', { groups: leaks });

  const crit = Object.fromEntries(CATEGORIES.map((c) => [c, 0])), out = SPLITS.flatMap((s) => rows[s]);
  for (const r of out) { const e = extractCritical(r.record.text); for (const c of CATEGORIES) crit[c] += e[c].length; }
  const warnings = [];
  for (const s of SPLITS) if (!rows[s].length) warnings.push(`EMPTY_SPLIT:${s}`);
  if (out.length < 30) warnings.push('SMALL_DATASET:<30 records; split ratios are only approximate');
  const totalCrit = Object.values(crit).reduce((a, b) => a + b, 0);
  if (totalCrit < 150) warnings.push('LOW_CRITICAL_TOKEN_COVERAGE:<150 critical tokens');
  if (dd.clusters.length) warnings.push(`NEAR_DUPLICATE_CLUSTERS:${dd.clusters.length}`);
  const quality = { schema_version: 'nexa-core-quality-report-v1', records_in: raw.length, records_out: out.length, quarantined: qcount, exact_duplicates_removed: dd.exact.length, near_duplicate_clusters: dd.clusters.length,
    near_duplicate_records: dd.clusters.reduce((a, c) => a + c.length, 0), rights_blocked: rightsBlocked, critical_tokens: crit, warnings, banner: BANNER };
  const splits = Object.fromEntries(SPLITS.map((s) => [s, { records: rows[s].length, groups: groups[s].size, purpose: SPLIT_PURPOSE[s] }]));
  const synthetic = out.every((r) => r.record.synthetic === true);
  quarantine.sort((a, b) => a.line - b.line);
  return { rows, quarantine, quality, splits, meta: { seed, task, ratios, threshold, datasetVersion, generatedAt, synthetic, salt_fingerprint: sha256('nexa-core-salt-fp|' + salt).slice(0, 16) } };
}

/** Writes the dataset into an EXPLICIT empty (or new) directory. Caller is responsible for path policy (see cli). */
export function writeDataset(outDir, result) {
  if (!outDir || typeof outDir !== 'string') throw new CoreError('OUT_DIR_REQUIRED');
  if (existsSync(outDir) && readdirSync(outDir).length) throw new CoreError('OUT_DIR_NOT_EMPTY');
  mkdirSync(outDir, { recursive: true });
  const files = [], put = (name, content, records) => { writeFileSync(join(outDir, name), content); files.push({ path: name, sha256: sha256(content), bytes: Buffer.byteLength(content), records }); };
  for (const s of SPLITS) put(`${s}.jsonl`, toJsonl(result.rows[s]), result.rows[s].length);
  put('quarantine.jsonl', toJsonl(result.quarantine), result.quarantine.length);
  put('quality-report.json', canonicalize(result.quality) + '\n', 1);
  const m = result.meta;
  const manifest = { schema_version: 'nexa-core-dataset-manifest-v1', dataset_version: m.datasetVersion, pipeline_version: PIPELINE_VERSION, task: m.task, synthetic: m.synthetic, banner: BANNER, seed: m.seed, salt_fingerprint: m.salt_fingerprint,
    ratios: m.ratios, near_dup_threshold: m.threshold, generated_at: m.generatedAt, splits: result.splits, files, overall_digest: overallDigest(files), quality: result.quality };
  const check = validateDatasetManifest(manifest);
  if (!check.ok) throw new CoreError('MANIFEST_INVALID', check.errors.map((e) => e.path + ':' + e.code).join(','));
  const mText = canonicalize(manifest) + '\n';
  writeFileSync(join(outDir, 'manifest.json'), mText);
  const entries = [...files, { path: 'manifest.json', sha256: sha256(mText), bytes: Buffer.byteLength(mText), records: 1 }];
  writeFileSync(join(outDir, 'integrity.json'), canonicalize({ schema_version: 'nexa-core-integrity-manifest-v1', algorithm: 'sha256', entries, overall_digest: overallDigest(entries) }) + '\n');
  return manifest;
}

/** Verifies a written dataset directory: schemas, per-file SHA-256, overall digests, no leakage, no unexpected files. */
export function verifyDataset(dir) {
  const reasons = [], rd = (n) => { try { return readFileSync(join(dir, n)); } catch { reasons.push(`MISSING_FILE:${n}`); return null; } };
  const mBytes = rd('manifest.json'), iBytes = rd('integrity.json');
  if (!mBytes || !iBytes) return { ok: false, reasons };
  let manifest, integrity;
  try { manifest = JSON.parse(mBytes); integrity = JSON.parse(iBytes); } catch { return { ok: false, reasons: ['JSON_PARSE_ERROR'] }; }
  const mv = validateDatasetManifest(manifest), iv = validateIntegrityManifest(integrity);
  if (!mv.ok) reasons.push(...mv.errors.map((e) => `MANIFEST_${e.code}:${e.path}`));
  if (!iv.ok) reasons.push(...iv.errors.map((e) => `INTEGRITY_${e.code}:${e.path}`));
  if (reasons.length) return { ok: false, reasons };
  if (overallDigest(manifest.files) !== manifest.overall_digest) reasons.push('MANIFEST_OVERALL_DIGEST_MISMATCH');
  const intMap = new Map(integrity.entries.map((e) => [e.path, e]));
  for (const f of [...manifest.files, { path: 'manifest.json', sha256: sha256(mBytes), bytes: mBytes.length }]) {
    const e = intMap.get(f.path), b = f.path === 'manifest.json' ? mBytes : rd(f.path);
    if (!e) { reasons.push(`INTEGRITY_ENTRY_MISSING:${f.path}`); continue; }
    if (!b) continue;
    if (sha256(b) !== f.sha256 || sha256(b) !== e.sha256) reasons.push(`FILE_DIGEST_MISMATCH:${f.path}`);
    if (b.length !== f.bytes) reasons.push(`FILE_SIZE_MISMATCH:${f.path}`);
  }
  const expected = new Set([...manifest.files.map((f) => f.path), 'manifest.json', 'integrity.json']);
  for (const n of readdirSync(dir)) if (!expected.has(n)) reasons.push(`UNEXPECTED_FILE:${n}`);
  if (!reasons.length) {
    const all = [];
    for (const s of SPLITS) {
      const rows = parseJsonl(readFileSync(join(dir, `${s}.jsonl`), 'utf8'));
      for (const r of rows) { if (r.split !== s) reasons.push(`ROW_IN_WRONG_FILE:${s}`); all.push({ group_id: r.record.group_id, split: s }); if (manifest.synthetic && r.record.synthetic !== true) reasons.push('NON_SYNTHETIC_ROW_IN_SYNTHETIC_DATASET'); }
    }
    const leaks = findLeakage(all); if (leaks.length) reasons.push(`SPLIT_LEAKAGE:${leaks.length}`);
    const qr = validate(QualityReportSchema, JSON.parse(readFileSync(join(dir, 'quality-report.json'), 'utf8'))); if (!qr.ok) reasons.push('QUALITY_REPORT_INVALID');
  }
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)], manifest };
}
