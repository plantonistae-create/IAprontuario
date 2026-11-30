// Train/validation/test split for the diverse set with group-level leakage prevention and near-duplicate clustering across splits,
// plus a frozen-test-set manifest and versioned dataset releases (semver + digest chain). Pure/deterministic; no I/O except the explicit writer in releases tooling.
import { CoreError, digestOf, sha256, canonicalize } from '../lib/util.mjs';
import { shingles, jaccard } from './dedupe.mjs';
import { assignSplits, findLeakage, SPLITS } from './split.mjs';
import { dedupe } from './dedupe.mjs';

export const DIVERSE_SPLIT_SEED = 'nexa-s79-diverse-split-v1';
export const DIVERSE_SPLIT_SALT = 'nexa-s79-public-synthetic-salt-v1'; // synthetic data only: the salt is public by design
export const NEAR_DUP_THRESHOLD = 0.5;
export const DIVERSE_RATIOS = { train: 0.7, validation: 0.1, test: 0.2 };

/** @returns {{splitOf:Map<string,string>, byId:Record<string,string[]>, audit:object}} */
export function buildDiverseSplits(records, { seed = DIVERSE_SPLIT_SEED, salt = DIVERSE_SPLIT_SALT, ratios = DIVERSE_RATIOS, threshold = NEAR_DUP_THRESHOLD } = {}) {
  const dd = dedupe(records, { threshold }); // clusters near-duplicates (never drops them); exact dups are reported
  if (dd.exact.length) throw new CoreError('DIVERSE_EXACT_DUPLICATES', `${dd.exact.length} exact duplicate records`);
  const splitOf = assignSplits(records, { seed, salt, ratios, nearDupPairs: dd.pairs });
  const byId = Object.fromEntries(SPLITS.map((s) => [s, []]));
  for (const r of records) byId[splitOf.get(r.record_id)].push(r.record_id);
  for (const s of SPLITS) byId[s].sort();
  return { splitOf, byId, audit: auditSplits(records, splitOf, { threshold, nearDupPairs: dd.pairs.length, clusters: dd.clusters.length }) };
}

/** Independent re-audit: group leakage, cross-split near-duplicate maximum Jaccard (all pairs, not just clustered ones), per-split sizes. */
export function auditSplits(records, splitOf, { threshold = NEAR_DUP_THRESHOLD, nearDupPairs = null, clusters = null } = {}) {
  const leaks = findLeakage(records.map((r) => ({ group_id: r.group_id, split: splitOf.get(r.record_id) })));
  const sh = records.map((r) => shingles(r.text, 3)), cross = [];
  let maxCross = 0;
  for (let i = 0; i < records.length; i++) for (let j = i + 1; j < records.length; j++) {
    if (splitOf.get(records[i].record_id) === splitOf.get(records[j].record_id)) continue;
    const x = jaccard(sh[i], sh[j]); if (x > maxCross) maxCross = x; if (x >= threshold) cross.push([records[i].record_id, records[j].record_id, x]);
  }
  const sizes = Object.fromEntries(SPLITS.map((s) => [s, records.filter((r) => splitOf.get(r.record_id) === s).length]));
  const owners = new Map(); for (const r of records) { const s = owners.get(r.owner) ?? new Set(); s.add(splitOf.get(r.record_id)); owners.set(r.owner, s); }
  return { threshold, group_leakage: leaks, owner_leakage: [...owners].filter(([, s]) => s.size > 1).map(([o]) => o), cross_split_near_duplicates: cross, max_cross_split_jaccard: maxCross, within_data_near_dup_pairs: nearDupPairs, near_dup_clusters: clusters, sizes, ok: !leaks.length && !cross.length };
}

const recDigest = (r) => digestOf(r);
export const splitDigest = (records, ids) => { const set = new Set(ids); return digestOf(records.filter((r) => set.has(r.record_id)).sort((a, b) => (a.record_id < b.record_id ? -1 : 1)).map((r) => [r.record_id, recDigest(r)])); };

// ---------------- versioned releases: semver + digest chain ----------------
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const GENESIS = '0'.repeat(64);
export const parseSemver = (v) => { const m = SEMVER.exec(v); if (!m) throw new CoreError('SEMVER_INVALID', String(v)); return m.slice(1).map(Number); };
const cmp = (a, b) => { const x = parseSemver(a), y = parseSemver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
export const releaseDigest = (rel) => sha256(canonicalize({ ...rel, release_digest: undefined }));

/**
 * Create the next release. Bump rules: test-set digest change => MAJOR (frozen test set must never change silently); train/validation change => MINOR; gold/doc-only change => PATCH.
 * `previous` is the previous release object or null (genesis).
 */
export function createRelease(previous, { version, records, byId, goldDigest, notes = '', generatedAt = null }) {
  parseSemver(version);
  const content = { train: splitDigest(records, byId.train), validation: splitDigest(records, byId.validation), test: splitDigest(records, byId.test), gold: goldDigest };
  if (previous) {
    if (cmp(version, previous.version) <= 0) throw new CoreError('RELEASE_VERSION_NOT_INCREASING', `${version} <= ${previous.version}`);
    const [pM, pm, pp] = parseSemver(previous.version), [M, m, p] = parseSemver(version);
    const testChanged = content.test !== previous.content.test, trainChanged = content.train !== previous.content.train || content.validation !== previous.content.validation;
    if (testChanged && M === pM) throw new CoreError('RELEASE_FROZEN_TEST_CHANGED_WITHOUT_MAJOR', 'frozen test set changed: a MAJOR bump is required');
    if (!testChanged && trainChanged && M === pM && m === pm) throw new CoreError('RELEASE_TRAIN_CHANGED_WITHOUT_MINOR', 'train/validation changed: at least a MINOR bump is required');
    if (!testChanged && !trainChanged && content.gold === previous.content.gold && pp === p && m === pm && M === pM) throw new CoreError('RELEASE_NO_CHANGE', 'identical content');
  }
  const rel = { schema_version: 'nexa-core-dataset-release-v1', version, parent_release_digest: previous ? previous.release_digest : GENESIS, counts: { train: byId.train.length, validation: byId.validation.length, test: byId.test.length }, content, test_set_frozen: true, notes, generated_at: generatedAt };
  return { ...rel, release_digest: releaseDigest(rel) };
}
/** @returns {{ok:boolean, reasons:string[]}} verifies digest chain, genesis, semver monotonicity */
export function verifyReleaseChain(chain) {
  const reasons = []; let prev = null;
  if (!Array.isArray(chain) || !chain.length) return { ok: false, reasons: ['CHAIN_EMPTY'] };
  for (const [i, r] of chain.entries()) {
    try { parseSemver(r.version); } catch { reasons.push(`SEMVER_INVALID:${i}`); continue; }
    if (r.release_digest !== releaseDigest(r)) reasons.push(`RELEASE_DIGEST_MISMATCH:${r.version}`);
    if (r.parent_release_digest !== (prev ? prev.release_digest : GENESIS)) reasons.push(`PARENT_MISMATCH:${r.version}`);
    if (prev && cmp(r.version, prev.version) <= 0) reasons.push(`VERSION_NOT_INCREASING:${r.version}`);
    if (prev && r.content.test !== prev.content.test && parseSemver(r.version)[0] === parseSemver(prev.version)[0]) reasons.push(`FROZEN_TEST_CHANGED_WITHOUT_MAJOR:${r.version}`);
    prev = r;
  }
  return { ok: reasons.length === 0, reasons };
}
/** Verify a manifest against the current records: every pinned digest and split membership must match. */
export function verifyManifest(manifest, records, goldDigest) {
  const reasons = [], head = manifest.releases.at(-1), chain = verifyReleaseChain(manifest.releases);
  if (!chain.ok) reasons.push(...chain.reasons);
  const byId = manifest.splits;
  for (const s of SPLITS) { const d = splitDigest(records, byId[s]); if (d !== head.content[s]) reasons.push(`SPLIT_DIGEST_MISMATCH:${s}`); }
  if (head.content.gold !== goldDigest) reasons.push('GOLD_DIGEST_MISMATCH');
  if (manifest.frozen_test_set.digest !== head.content.test) reasons.push('FROZEN_TEST_DIGEST_NOT_HEAD');
  const all = new Set(records.map((r) => r.record_id)), seen = new Set();
  for (const s of SPLITS) for (const id of byId[s]) { if (!all.has(id)) reasons.push(`UNKNOWN_ID:${id}`); if (seen.has(id)) reasons.push(`ID_IN_TWO_SPLITS:${id}`); seen.add(id); }
  if (seen.size !== all.size) reasons.push('ID_COVERAGE_MISMATCH');
  return { ok: reasons.length === 0, reasons };
}
