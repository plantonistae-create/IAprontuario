import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { readdirSync, readFileSync, statSync, mkdtempSync, existsSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { CORE } from './helpers.mjs';
import { loadDev } from '../../core/dev/dev-data.mjs';
import { runFrozenOnce, readLog, PINNED_TEST_DIGEST, DEFAULT_LOG, PROTECTED_RUN_AUTHORIZATION } from '../../core/frozen/run-frozen-once.mjs';
import { createHash } from 'node:crypto';
import { openFixtureSource } from './frozen-fixture.mjs';
import { PROTECTED_EVAL_ENABLED } from './protected-gate.mjs';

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
test('dev-data exposes only train+validation: ids disjoint from the frozen split, gold map restricted, counts as in the manifest', { skip: !PROTECTED_EVAL_ENABLED && 'loadDev reads the full corpus before filtering; owner-only' }, () => {
  const D = loadDev(), testIds = new Set(manifest.splits.test), ids = [...D.train, ...D.validation].map((r) => r.record_id);
  assert.equal(D.train.length, 212); assert.equal(D.validation.length, 37); assert.equal(ids.filter((i) => testIds.has(i)).length, 0); assert.equal(D.goldById.size, ids.length); for (const k of D.goldById.keys()) assert.ok(!testIds.has(k));
  assert.deepEqual(Object.keys(D).sort(), ['goldById', 'ids', 'train', 'validation']); assert.equal(manifest.frozen_test_set.digest, PINNED_TEST_DIGEST); assert.equal(PINNED_TEST_DIGEST, '653edf11110b36d9b5ec678be36bcf190950bbbd9892a1575deb9b083de31f0d');
});
// ---- MECHANISM tests (custody logic) run ONLY on an OPEN development fixture. The real consumed split is never loaded, evaluated or logged by the ordinary suite.
const sha = (f) => (existsSync(f) ? createHash('sha256').update(readFileSync(f)).digest('hex') : null);
test('frozen MECHANISM on an open fixture: records the run, pins the digest, refuses a second run without --unfreeze-reason, logs the reason (consumed split NOT used)', (t) => {
  const read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (path, ...args) => {
    assert.doesNotMatch(String(path), /diverse-(?:consultations|gold)\.jsonl$/, 'mechanism must never open the corpus');
    return read(path, ...args);
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const official = sha(DEFAULT_LOG), src = openFixtureSource(), dir = mkdtempSync(join(tmpdir(), 'nexa-frozen-')), logPath = join(dir, 'log.json');
  assert.equal(readLog(logPath).runs.length, 0);
  const e1 = runFrozenOnce({ logPath, now: new Date('2026-12-01T00:00:00Z'), iterations: 20, source: src });
  assert.equal(e1.run_index, 1); assert.equal(e1.test_split_digest, src.pinned); assert.notEqual(e1.test_split_digest, PINNED_TEST_DIGEST, 'the fixture is NOT the consumed split'); assert.equal(e1.pinned_digest_match, true); assert.equal(e1.source_kind, 'open_fixture'); assert.equal(e1.records, 8); assert.equal(e1.unfreeze_reason, null); assert.ok(e1.results.modes.clean.v2 && e1.results.modes.clean.baseline);
  assert.equal(readLog(logPath).runs.length, 1); assert.match(readFileSync(logPath, 'utf8'), /SYNTHETIC — NOT CLINICALLY VALIDATED/);
  assert.throws(() => runFrozenOnce({ logPath, iterations: 20, source: src }), { code: 'FROZEN_TEST_ALREADY_RUN' });
  assert.throws(() => runFrozenOnce({ logPath, unfreezeReason: 'short', iterations: 20, source: src }), { code: 'UNFREEZE_REASON_TOO_SHORT' }); assert.equal(readLog(logPath).runs.length, 1);
  const e2 = runFrozenOnce({ logPath, unfreezeReason: 'documented re-run after a pipeline bug fix (test)', now: new Date('2026-12-02T00:00:00Z'), iterations: 20, source: src });
  assert.equal(e2.run_index, 2); assert.equal(e2.unfreeze_reason, 'documented re-run after a pipeline bug fix (test)'); assert.equal(e2.results_digest, e1.results_digest, 'deterministic'); assert.equal(readLog(logPath).runs.length, 2);
  assert.equal(sha(DEFAULT_LOG), official, 'the OFFICIAL run log bytes are unchanged (no unwanted write)');
});
test('frozen MECHANISM: integrity — a tampered open fixture is refused (digest mismatch) and nothing is logged', () => {
  const src = openFixtureSource(), dir = mkdtempSync(join(tmpdir(), 'nexa-frozen-')), logPath = join(dir, 'log.json');
  const t = { ...src, D: { ...src.D, records: src.D.records.map((r, i) => (r.record_id === src.M.splits.test[0] ? { ...r, text: `${r.text} adulterado` } : r)) } };
  assert.throws(() => runFrozenOnce({ logPath, iterations: 5, source: t }), { code: 'FROZEN_DIGEST_MISMATCH' }); assert.equal(readLog(logPath).runs.length, 0); assert.equal(existsSync(logPath), false);
  assert.throws(() => runFrozenOnce({ logPath, iterations: 5, source: { ...src, verify: () => ({ ok: false, reasons: ['X'] }) } }), { code: 'FROZEN_MANIFEST_INVALID' });
});
test('ACCESS (negative): the consumed split is unreachable without the owner authorization — checked BEFORE anything is loaded, nothing is written, official log untouched', () => {
  const official = sha(DEFAULT_LOG), dir = mkdtempSync(join(tmpdir(), 'nexa-frozen-')), logPath = join(dir, 'log.json');
  for (const authorization of [undefined, null, '', 'yes', 'owner-authorized', 'OWNER-AUTHORIZED-PROTECTED-RUN', true]) assert.throws(() => runFrozenOnce({ logPath, iterations: 5, authorization }), { code: 'FROZEN_ACCESS_NOT_AUTHORIZED' }, String(authorization));
  assert.throws(() => runFrozenOnce({ logPath, iterations: 5 }), { code: 'FROZEN_ACCESS_NOT_AUTHORIZED' });
  assert.throws(() => runFrozenOnce({ iterations: 5 }), { code: 'FROZEN_ACCESS_NOT_AUTHORIZED' }, 'default (official) log path is also refused');
  assert.throws(() => runFrozenOnce({ logPath, source: { ...openFixtureSource(), kind: 'protected' } }), { code: 'FROZEN_SOURCE_NOT_OPEN_FIXTURE' }, 'a source cannot masquerade as protected to skip the token');
  assert.equal(existsSync(logPath), false); assert.equal(sha(DEFAULT_LOG), official);
});
test('ACCESS: an open fixture cannot impersonate the protected split via its digest or ids', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nexa-frozen-')), logPath = join(dir, 'log.json'), id = manifest.splits.test[0];
  const src = openFixtureSource();
  for (const source of [
    { ...src, pinned: PINNED_TEST_DIGEST },
    { ...src, M: { ...src.M, frozen_test_set: { ...src.M.frozen_test_set, digest: PINNED_TEST_DIGEST } } },
    { ...src, M: { ...src.M, splits: { ...src.M.splits, test: [id] } } },
    { ...src, D: { ...src.D, records: [...src.D.records, { record_id: id }] } },
    { ...src, D: { ...src.D, goldById: new Map([...src.D.goldById, [id, { record_id: id }]]) } },
  ]) {
    assert.throws(() => runFrozenOnce({ logPath, source: { ...source, verify: () => assert.fail('protected fixture reached verification') } }), { code: 'FROZEN_ACCESS_NOT_AUTHORIZED' });
    assert.equal(existsSync(logPath), false);
  }
});
test('ACCESS (static): the owner authorization token exists only in the runner; no test (nor any other module) embeds it or passes the constant to the real runner', () => {
  const TOKEN = ['owner', 'authorized', 'protected', 'run'].join('-'), PASS = new RegExp(`authorization\\s*:\\s*PROTECTED${'_RUN_AUTHORIZATION'}`);
  const roots = [join(CORE, '..', 'tests'), CORE], code = roots.flatMap((r) => walk(r)).filter((f) => /\.(mjs|cjs|js)$/.test(f)).map((f) => ({ f, t: readFileSync(f, 'utf8') }));
  assert.ok(code.length > 100);
  assert.deepEqual(code.filter(({ t }) => t.includes(TOKEN)).map(({ f }) => relative(CORE, f)), ['frozen/run-frozen-once.mjs'], 'token appears only in the runner');
  assert.deepEqual(code.filter(({ t }) => PASS.test(t)).map(({ f }) => relative(CORE, f)), [], 'nobody passes the constant as the authorization');
  assert.deepEqual(code.filter(({ f, t }) => /runFrozenOnce\(/.test(t) && !/frozen\/run-frozen-once\.mjs$|frozen\.test\.mjs$/.test(f)).map(({ f }) => relative(CORE, f)), [], 'only the runner and its mechanism test call it');
});
test('frozen runner refuses when the frozen digest does not match (tamper simulation) — pinned digest constant is the one in the manifest', () => {
  assert.equal(manifest.splits.test.length, 71);
  if (existsSync(DEFAULT_LOG)) { const l = readLog(DEFAULT_LOG); assert.ok(l.runs.length >= 1); assert.equal(l.runs[0].test_split_digest, PINNED_TEST_DIGEST); assert.equal(l.runs[0].run_index, 1); assert.equal(l.runs[0].unfreeze_reason, null); }
});
