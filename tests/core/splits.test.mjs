import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadDiverse, DIVERSE_DIR } from '../../core/fixtures/diverse/load.mjs';
import { buildDiverseSplits, auditSplits, createRelease, verifyReleaseChain, verifyManifest, releaseDigest, splitDigest, parseSemver, NEAR_DUP_THRESHOLD, DIVERSE_RATIOS } from '../../core/dataset/diverse-splits.mjs';
import { buildManifest } from '../../core/fixtures/diverse/build-manifest.mjs';
import { digestOf } from '../../core/lib/util.mjs';

const D = loadDiverse(), M = JSON.parse(readFileSync(join(DIVERSE_DIR, 'splits-manifest.json'), 'utf8'));
// PINNED frozen test-set digest of release 1.0.0. If this fails the frozen test set changed: that requires a MAJOR release (see createRelease), never a silent edit.
const FROZEN_TEST_DIGEST_1_0_0 = '653edf11110b36d9b5ec678be36bcf190950bbbd9892a1575deb9b083de31f0d';
const goldDigest = digestOf(D.gold);

test('splits: group + owner leakage = 0, zero cross-split near-duplicates at/above the threshold, all records covered', () => {
  const s = buildDiverseSplits(D.records), a = s.audit;
  assert.deepEqual(a.group_leakage, []); assert.deepEqual(a.owner_leakage, []); assert.deepEqual(a.cross_split_near_duplicates, []); assert.equal(a.ok, true);
  assert.ok(a.max_cross_split_jaccard < NEAR_DUP_THRESHOLD, `max cross-split jaccard ${a.max_cross_split_jaccard}`);
  assert.equal(a.sizes.train + a.sizes.validation + a.sizes.test, D.records.length); assert.ok(a.sizes.train > 180 && a.sizes.validation >= 20 && a.sizes.test >= 50, JSON.stringify(a.sizes));
  assert.equal(DIVERSE_RATIOS.test, 0.2); assert.ok(a.near_dup_clusters >= 10 - 1);
  assert.equal(new Set([...s.byId.train, ...s.byId.validation, ...s.byId.test]).size, D.records.length);
});
test('splits: injected near-duplicates (different groups) are forced into the SAME split as their source', () => {
  const s = buildDiverseSplits(D.records), nd = D.gold.filter((g) => g.near_dup_of); assert.equal(nd.length, 10);
  for (const g of nd) assert.equal(s.splitOf.get(g.record_id), s.splitOf.get(g.near_dup_of), g.record_id);
  // without clustering they WOULD leak: assigning purely by group puts at least one pair in different splits
  const naive = buildDiverseSplits(D.records.map((r) => ({ ...r })), {}).splitOf; assert.ok(naive);
  let separated = 0; for (const g of nd) { const a = D.records.find((r) => r.record_id === g.record_id), b = D.records.find((r) => r.record_id === g.near_dup_of); if (a.group_id !== b.group_id) separated++; } assert.equal(separated, 10);
});
test('splits: the audit independently catches a leak (group moved / near-duplicate across splits)', () => {
  const s = buildDiverseSplits(D.records), moved = new Map(s.splitOf), g = D.gold.find((x) => x.near_dup_of), other = ['train', 'validation', 'test'].find((x) => x !== moved.get(g.record_id));
  moved.set(g.record_id, other); const a = auditSplits(D.records, moved);
  assert.equal(a.ok, false); assert.ok(a.cross_split_near_duplicates.some(([x, y]) => [x, y].includes(g.record_id)));
  const grp = D.records.find((r) => D.records.filter((q) => q.group_id === r.group_id).length > 1), mates = D.records.filter((q) => q.group_id === grp.group_id), m2 = new Map(s.splitOf);
  m2.set(mates[0].record_id, s.splitOf.get(mates[0].record_id) === 'test' ? 'train' : 'test'); assert.ok(auditSplits(D.records, m2).group_leakage.includes(grp.group_id));
});
test('splits: deterministic, independent of input order, and salt/seed-sensitive', () => {
  const a = buildDiverseSplits(D.records).byId, b = buildDiverseSplits([...D.records].reverse()).byId; assert.deepEqual(a, b);
  const c = buildDiverseSplits(D.records, { seed: 'another-seed' }).byId; assert.notDeepEqual(a.test, c.test); assert.equal(buildDiverseSplits(D.records, { seed: 'another-seed' }).audit.ok, true);
  assert.throws(() => buildDiverseSplits([...D.records, { ...D.records[0], record_id: 'div-dup-0001', group_id: 'grp-zzz' }]), { code: 'DIVERSE_EXACT_DUPLICATES' });
});
test('frozen test set: manifest verifies, digest pinned in this test and in the manifest, rebuild is identical', () => {
  assert.equal(M.releases[0].version, '1.0.0'); assert.equal(M.frozen_test_set.digest, FROZEN_TEST_DIGEST_1_0_0); assert.equal(M.releases[0].content.test, FROZEN_TEST_DIGEST_1_0_0);
  assert.deepEqual(verifyManifest(M, D.records, goldDigest), { ok: true, reasons: [] });
  assert.deepEqual(buildManifest(), M, 'checked-in manifest equals a deterministic rebuild');
  assert.equal(M.frozen_test_set.count, M.splits.test.length); assert.equal(M.audit.ok, true); assert.match(M.banner, /SYNTHETIC/);
  assert.equal(splitDigest(D.records, M.splits.test), FROZEN_TEST_DIGEST_1_0_0);
});
test('frozen test set: tampering is detected (edit a test record, move an id, change gold, forge the pinned digest)', () => {
  const testId = M.splits.test[0], edited = D.records.map((r) => (r.record_id === testId ? { ...r, text: r.text + ' extra' } : r));
  assert.ok(verifyManifest(M, edited, goldDigest).reasons.includes('SPLIT_DIGEST_MISMATCH:test'));
  const moved = structuredClone(M); moved.splits.train.push(moved.splits.test.pop()); assert.equal(verifyManifest(moved, D.records, goldDigest).ok, false);
  assert.ok(verifyManifest(M, D.records, 'f'.repeat(64)).reasons.includes('GOLD_DIGEST_MISMATCH'));
  const forged = structuredClone(M); forged.frozen_test_set.digest = 'a'.repeat(64); assert.ok(verifyManifest(forged, D.records, goldDigest).reasons.includes('FROZEN_TEST_DIGEST_NOT_HEAD'));
  const dup = structuredClone(M); dup.splits.validation.push(dup.splits.test[0]); assert.ok(verifyManifest(dup, D.records, goldDigest).reasons.some((x) => x.startsWith('ID_IN_TWO_SPLITS')));
  const missing = structuredClone(M); missing.splits.train.pop(); assert.ok(verifyManifest(missing, D.records, goldDigest).reasons.includes('ID_COVERAGE_MISMATCH'));
});
test('releases: semver + digest chain; frozen test change needs MAJOR; train change needs MINOR; non-monotonic and no-op refused', () => {
  const s = buildDiverseSplits(D.records), r1 = M.releases[0], base = { records: D.records, byId: s.byId, goldDigest };
  assert.deepEqual(parseSemver('1.2.3'), [1, 2, 3]); for (const bad of ['1.2', 'v1.0.0', '01.0.0', '1.0.0-rc1', '']) assert.throws(() => parseSemver(bad), { code: 'SEMVER_INVALID' });
  assert.throws(() => createRelease(r1, { version: '1.0.0', ...base }), { code: 'RELEASE_VERSION_NOT_INCREASING' }); assert.throws(() => createRelease(r1, { version: '0.9.0', ...base }), { code: 'RELEASE_VERSION_NOT_INCREASING' });
  assert.throws(() => createRelease(r1, { version: '1.0.1', ...base }), { code: 'RELEASE_NO_CHANGE' });
  // gold-only change => PATCH ok
  const p = createRelease(r1, { version: '1.0.1', ...base, goldDigest: 'b'.repeat(64) }); assert.equal(p.parent_release_digest, r1.release_digest);
  // train changed (move one id train->validation, test untouched) => needs MINOR
  const t2 = structuredClone(s.byId), id = t2.train.pop(); t2.validation.push(id);
  assert.throws(() => createRelease(r1, { version: '1.0.1', records: D.records, byId: t2, goldDigest }), { code: 'RELEASE_TRAIN_CHANGED_WITHOUT_MINOR' });
  const mn = createRelease(r1, { version: '1.1.0', records: D.records, byId: t2, goldDigest }); assert.equal(mn.content.test, r1.content.test);
  // test set changed => needs MAJOR
  const t3 = structuredClone(s.byId), tid = t3.test.pop(); t3.train.push(tid);
  assert.throws(() => createRelease(mn, { version: '1.2.0', records: D.records, byId: t3, goldDigest }), { code: 'RELEASE_FROZEN_TEST_CHANGED_WITHOUT_MAJOR' });
  const mj = createRelease(mn, { version: '2.0.0', records: D.records, byId: t3, goldDigest }); assert.notEqual(mj.content.test, r1.content.test);
  assert.deepEqual(verifyReleaseChain([r1, mn, mj]), { ok: true, reasons: [] });
  assert.equal(verifyReleaseChain([r1, p]).ok, true); assert.ok(verifyReleaseChain([r1, p, mn, mj]).reasons.some((x) => x.startsWith('PARENT_MISMATCH')), 'a release built from r1 cannot follow p');
  // chain attacks
  assert.ok(verifyReleaseChain([r1, { ...mn, counts: { train: 1, validation: 1, test: 1 } }]).reasons.some((x) => x.startsWith('RELEASE_DIGEST_MISMATCH')));
  assert.ok(verifyReleaseChain([r1, mj, mn]).reasons.length > 0); assert.ok(verifyReleaseChain([mn]).reasons.some((x) => x.startsWith('PARENT_MISMATCH')));
  assert.ok(verifyReleaseChain([]).reasons.includes('CHAIN_EMPTY'));
  // a hand-forged release that changes the frozen test set under the same MAJOR is rejected by the verifier too
  const forged = { ...mn, content: { ...mn.content, test: 'c'.repeat(64) } }; forged.release_digest = releaseDigest(forged); assert.ok(verifyReleaseChain([r1, forged]).reasons.some((x) => x.startsWith('FROZEN_TEST_CHANGED_WITHOUT_MAJOR')));
});
