import { defineSchema, validate } from './engine.mjs';
import { PURPOSES, TASKS } from './rights-grant.mjs';
import { sha256, canonicalize } from '../lib/util.mjs';

export const BANNER = 'SYNTHETIC — NOT CLINICALLY VALIDATED';
const FILE = { type: 'schema', schema: defineSchema({ nested: true, name: 'manifest-file', version: 'nexa-core-manifest-file-v1', fields: { path: { type: 'string', pattern: /^[A-Za-z0-9._-]{1,80}$/ }, sha256: { type: 'sha256' }, bytes: { type: 'integer', min: 0 }, records: { type: 'integer', min: 0 } } }) };
const INT = { type: 'integer', min: 0 };
export const SplitStatSchema = defineSchema({ nested: true, name: 'split-stat', version: 'nexa-core-split-stat-v1', fields: { records: INT, groups: INT, purpose: { type: 'enum', values: PURPOSES } } });
export const QualityReportSchema = defineSchema({
  name: 'quality-report', version: 'nexa-core-quality-report-v1',
  fields: {
    records_in: INT, records_out: INT, quarantined: { type: 'map', of: INT }, exact_duplicates_removed: INT, near_duplicate_clusters: INT, near_duplicate_records: INT,
    rights_blocked: INT, critical_tokens: { type: 'map', of: INT }, warnings: { type: 'array', items: { type: 'string', maxLength: 300 } }, banner: { type: 'string', equals: BANNER },
  },
});
const DATA_FILE_NAMES = ['train.jsonl', 'validation.jsonl', 'test.jsonl', 'quarantine.jsonl', 'quality-report.json'];

/** Dataset manifest. The salt is never stored (only a short fingerprint). */
export const DatasetManifestSchema = defineSchema({
  name: 'dataset-manifest', version: 'nexa-core-dataset-manifest-v1',
  fields: {
    dataset_version: { type: 'string', minLength: 1, maxLength: 100 }, pipeline_version: { type: 'string', minLength: 1, maxLength: 100 },
    task: { type: 'enum', values: TASKS }, synthetic: { type: 'boolean' }, banner: { type: 'string', equals: BANNER },
    seed: { type: 'string', minLength: 1, maxLength: 100 }, salt_fingerprint: { type: 'string', pattern: /^[0-9a-f]{16}$/ },
    ratios: { type: 'map', of: { type: 'number', min: 0, max: 1 } }, near_dup_threshold: { type: 'number', min: 0, max: 1 },
    generated_at: { type: 'iso', nullable: true }, splits: { type: 'map', of: { type: 'schema', schema: SplitStatSchema } },
    files: { type: 'array', items: FILE, minItems: 1, maxItems: 20 }, overall_digest: { type: 'sha256' },
    quality: { type: 'schema', schema: QualityReportSchema },
  },
  refine(o, err) {
    const names = o.files.map((f) => f.path);
    if (new Set(names).size !== names.length) err('files', 'DUPLICATE_FILE_ENTRY');
    for (const n of names) if (!DATA_FILE_NAMES.includes(n)) err('files', 'UNEXPECTED_FILE_ENTRY');
  },
});

export const IntegrityManifestSchema = defineSchema({
  name: 'integrity-manifest', version: 'nexa-core-integrity-manifest-v1',
  fields: { algorithm: { type: 'string', equals: 'sha256' }, entries: { type: 'array', items: FILE, minItems: 1, maxItems: 30 }, overall_digest: { type: 'sha256' } },
});

/** Overall digest over (path, sha256) pairs in path order; independent of byte counts. */
export function overallDigest(entries) {
  return sha256([...entries].sort((a, b) => (a.path < b.path ? -1 : 1)).map((e) => `${e.path}\t${e.sha256}\n`).join(''));
}
export const validateDatasetManifest = (o) => validate(DatasetManifestSchema, o);
export const validateIntegrityManifest = (o) => {
  const r = validate(IntegrityManifestSchema, o);
  if (r.ok && overallDigest(o.entries) !== o.overall_digest) r.errors.push({ path: 'overall_digest', code: 'DIGEST_MISMATCH', message: 'overall digest does not match entries' }), r.ok = false;
  return r;
};
export { canonicalize };
