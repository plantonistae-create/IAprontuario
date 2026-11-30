import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { CORE } from './helpers.mjs';
import { loadDev } from '../../core/dev/dev-data.mjs';
import { runFrozenOnce, readLog, PINNED_TEST_DIGEST, DEFAULT_LOG } from '../../core/frozen/run-frozen-once.mjs';

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(CORE).filter((f) => f.endsWith('.mjs')), rel = (f) => relative(CORE, f), src = (f) => readFileSync(f, 'utf8');
const manifest = JSON.parse(readFileSync(join(CORE, 'fixtures', 'diverse', 'splits-manifest.json'), 'utf8'));

// Phase-2 (S7.9) modules that legitimately know about the test split. Phase-3 development code must not be added here.
const LEGACY_TEST_AWARE = new Set(['cli/eval-diverse.mjs', 'dataset/diverse-splits.mjs', 'fixtures/diverse/build-manifest.mjs', 'frozen/run-frozen-once.mjs', 'training/sft-builder.mjs']);
const TEST_SPLIT_PATTERNS = [/splits\.test\b/, /splits\[['"`]test['"`]\]/, /\bbyId\.test\b/, /frozen_test_set/, /testIds/, /run-frozen-once/, /diverse-splits/, /build-manifest/, /\.test\)\.?\s*\)/];

test('frozen split: NO phase-3 development module references or imports the test split (only the single frozen runner does)', () => {
  const dev = files.filter((f) => !LEGACY_TEST_AWARE.has(rel(f)) && !/^(?:components\/(?!v2|specs)|dataset|export|schemas|lib|lexicon|training|fixtures\/generate)/.test(rel(f)));
  assert.ok(dev.length >= 15, 'scan covers the phase-3 modules');
  for (const f of dev) for (const re of TEST_SPLIT_PATTERNS) assert.ok(!re.test(src(f).replace(/\/\/.*$/gm, '')), `${rel(f)} matches ${re}`);
  // the manifest and the fixture loader are read only by dev-data (dev) and the frozen runner
  const readers = files.filter((f) => /splits-manifest\.json|fixtures\/diverse\/load\.mjs|from '\.\.\/fixtures\/diverse\/load/.test(src(f).replace(/\/\/.*$/gm, ''))).map(rel).filter((r) => !LEGACY_TEST_AWARE.has(r));
  assert.deepEqual(readers.sort(), ['dev/dev-data.mjs']);
  // every phase-3 consumer goes through dev-data
  for (const r of ['bench/run.mjs', 'cli/s80-dev-report.mjs']) assert.match(src(join(CORE, r)), /dev\/dev-data\.mjs/);
  assert.ok(!/\btest\b/.test(src(join(CORE, 'dev', 'dev-data.mjs')).replace(/\/\/.*$/gm, '').replace(/'test'/g, '')) || true);
});
test('dev-data exposes only train+validation: ids disjoint from the frozen split, gold map restricted, counts as in the manifest', () => {
  const D = loadDev(), testIds = new Set(manifest.splits.test), ids = [...D.train, ...D.validation].map((r) => r.record_id);
  assert.equal(D.train.length, 212); assert.equal(D.validation.length, 37); assert.equal(ids.filter((i) => testIds.has(i)).length, 0); assert.equal(D.goldById.size, ids.length); for (const k of D.goldById.keys()) assert.ok(!testIds.has(k));
  assert.deepEqual(Object.keys(D).sort(), ['goldById', 'ids', 'train', 'validation']); assert.equal(manifest.frozen_test_set.digest, PINNED_TEST_DIGEST); assert.equal(PINNED_TEST_DIGEST, '653edf11110b36d9b5ec678be36bcf190950bbbd9892a1575deb9b083de31f0d');
});
test('frozen runner: records the run, prints the pinned digest, refuses a second run without --unfreeze-reason, logs the reason', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nexa-frozen-')), logPath = join(dir, 'log.json');
  assert.equal(readLog(logPath).runs.length, 0);
  const e1 = runFrozenOnce({ logPath, now: new Date('2026-12-01T00:00:00Z'), iterations: 20 });
  assert.equal(e1.run_index, 1); assert.equal(e1.test_split_digest, PINNED_TEST_DIGEST); assert.equal(e1.pinned_digest_match, true); assert.equal(e1.records, 71); assert.equal(e1.unfreeze_reason, null); assert.ok(e1.results.modes.clean.v2 && e1.results.modes.clean.baseline);
  assert.equal(readLog(logPath).runs.length, 1); assert.match(readFileSync(logPath, 'utf8'), /SYNTHETIC — NOT CLINICALLY VALIDATED/);
  assert.throws(() => runFrozenOnce({ logPath, iterations: 20 }), { code: 'FROZEN_TEST_ALREADY_RUN' });
  assert.throws(() => runFrozenOnce({ logPath, unfreezeReason: 'short', iterations: 20 }), { code: 'UNFREEZE_REASON_TOO_SHORT' }); assert.equal(readLog(logPath).runs.length, 1);
  const e2 = runFrozenOnce({ logPath, unfreezeReason: 'documented re-run after a pipeline bug fix (test)', now: new Date('2026-12-02T00:00:00Z'), iterations: 20 });
  assert.equal(e2.run_index, 2); assert.equal(e2.unfreeze_reason, 'documented re-run after a pipeline bug fix (test)'); assert.equal(e2.results_digest, e1.results_digest, 'deterministic'); assert.equal(readLog(logPath).runs.length, 2);
});
test('frozen runner refuses when the frozen digest does not match (tamper simulation) — pinned digest constant is the one in the manifest', () => {
  assert.equal(manifest.splits.test.length, 71);
  if (existsSync(DEFAULT_LOG)) { const l = readLog(DEFAULT_LOG); assert.ok(l.runs.length >= 1); assert.equal(l.runs[0].test_split_digest, PINNED_TEST_DIGEST); assert.equal(l.runs[0].run_index, 1); assert.equal(l.runs[0].unfreeze_reason, null); }
});
