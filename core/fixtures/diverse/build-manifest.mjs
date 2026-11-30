// Builds/refreshes core/fixtures/diverse/splits-manifest.json (frozen test digest pinned + release chain). Deterministic.
// node core/fixtures/diverse/build-manifest.mjs [--write]   Appending a release requires an explicit --version X.Y.Z (semver rules are enforced by createRelease).
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { loadDiverse } from './load.mjs';
import { buildDiverseSplits, createRelease, DIVERSE_SPLIT_SEED, DIVERSE_SPLIT_SALT, NEAR_DUP_THRESHOLD, DIVERSE_RATIOS } from '../../dataset/diverse-splits.mjs';
import { digestOf, canonicalize } from '../../lib/util.mjs';

const here = dirname(fileURLToPath(import.meta.url)), PATH = join(here, 'splits-manifest.json');
export function buildManifest({ version = '1.0.0', previous = null, notes = 'initial diverse synthetic release' } = {}) {
  const { records, gold } = loadDiverse(), sp = buildDiverseSplits(records), goldDigest = digestOf(gold);
  const rel = createRelease(previous?.releases?.at(-1) ?? null, { version, records, byId: sp.byId, goldDigest, notes });
  return { schema_version: 'nexa-core-diverse-splits-manifest-v1', banner: 'SYNTHETIC — NOT CLINICALLY VALIDATED', dataset: 'nexa-core-diverse-synthetic', seed: DIVERSE_SPLIT_SEED, salt: DIVERSE_SPLIT_SALT, ratios: DIVERSE_RATIOS, near_dup_threshold: NEAR_DUP_THRESHOLD,
    splits: sp.byId, frozen_test_set: { frozen: true, count: sp.byId.test.length, digest: rel.content.test, policy: 'never used for training, tuning or threshold selection; any change requires a MAJOR release' }, audit: sp.audit, releases: [...(previous?.releases ?? []), rel] };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--write')) {
  const v = process.argv.indexOf('--version'), prev = existsSync(PATH) ? JSON.parse(readFileSync(PATH, 'utf8')) : null;
  const m = buildManifest({ version: v > 0 ? process.argv[v + 1] : '1.0.0', previous: prev });
  writeFileSync(PATH, JSON.stringify(m, null, 1) + '\n');
  process.stdout.write(`wrote manifest v${m.releases.at(-1).version} test_digest=${m.frozen_test_set.digest} sizes=${canonicalize(m.audit.sizes)} audit_ok=${m.audit.ok}\n`);
}
