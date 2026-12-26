// ACCESS tests (not logic, not integration): prove the ORDINARY development suite cannot evaluate the consumed frozen split (71 records).
// Three tiers are kept apart:  (1) CUSTODY — loads records/ids only to verify digests/manifests, never evaluates;  (2) MECHANISM — runs the frozen runner on an OPEN fixture;  (3) PROTECTED EXECUTION — owner-gated, skipped here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CORE } from './helpers.mjs';
import { devDiverse, PROTECTED_EVAL_ENABLED } from './protected-gate.mjs';
import { openFixtureSource } from './frozen-fixture.mjs';
import { loadDev } from '../../core/dev/dev-data.mjs';

const TESTS = join(CORE, '..', 'tests'), walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(TESTS).filter((f) => /\.(mjs|cjs)$/.test(f)).map((f) => ({ rel: relative(TESTS, f), t: readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '') }));
const TEST_SPLIT = /splits\.test\b|splits\[['"`]test['"`]\]|frozen_test_set|M\.splits\.test/;
const EVALUATES = /evaluateSections|evaluateDiarization|scoreSystem|runBaseline|runV2|collectPoints|runEval\b|runFrozenOnce/;
const CUSTODY = new Set(['core/splits.test.mjs', 'core/registry-sft.test.mjs', 'core/frozen.test.mjs']);   // read ids / records to VERIFY digests and contamination rules
const GATED = new Set(['core/routing.test.mjs', 'core/diverse-eval.test.mjs']);                              // legacy tests that EVALUATE the split: kept, owner-gated

test('dev view: train+validation only, disjoint from the consumed split; the ordinary suite evaluates this view', { skip: !PROTECTED_EVAL_ENABLED && 'loadDev reads the full corpus before filtering; owner-only' }, () => {
  const D = devDiverse(), dev = loadDev(); assert.equal(D.records.length, dev.train.length + dev.validation.length); assert.equal(D.records.length, 249);
  const M = JSON.parse(readFileSync(join(CORE, 'fixtures', 'diverse', 'splits-manifest.json'), 'utf8')), consumed = new Set(M.splits.test);   // ids only
  assert.equal(D.records.filter((r) => consumed.has(r.record_id)).length, 0); assert.equal([...D.goldById.keys()].filter((k) => consumed.has(k)).length, 0);
});
test('the self-contained synthetic mechanism fixture is disjoint from the consumed split', () => {
  const src = openFixtureSource(), M = JSON.parse(readFileSync(join(CORE, 'fixtures', 'diverse', 'splits-manifest.json'), 'utf8')), consumed = new Set(M.splits.test);
  assert.equal(src.kind, 'open_fixture'); assert.ok(src.D.records.every((r) => r.record_id.startsWith('mechanism-'))); assert.ok(!/loadDev|loadDiverse/.test(files.find((f) => f.rel === 'core/frozen-fixture.mjs').t)); assert.ok([...src.devIds].every((id) => !consumed.has(id))); assert.notEqual(src.pinned, M.frozen_test_set.digest);
});
test('static: only the declared custody and owner-gated tests mention the consumed split; nobody else does', () => {
  const touching = files.filter(({ t }) => TEST_SPLIT.test(t)).map(({ rel }) => rel).sort();
  const allowed = new Set([...CUSTODY, ...GATED, 'core/protected-access.test.mjs', 'core/frozen-fixture.mjs']);   // the last two only name the manifest keys to build/verify the OPEN fixture
  assert.deepEqual(touching.filter((r) => !allowed.has(r)), [], 'unexpected test(s) touch the consumed split');
  for (const r of GATED) assert.ok(files.find((f) => f.rel === r).t.includes('protectedOpts'), `${r} lost its owner gate`);
});
test('custody tests verify digests/manifests but never EVALUATE records (tier separation)', () => {
  for (const r of ['core/splits.test.mjs', 'core/registry-sft.test.mjs']) assert.ok(!EVALUATES.test(files.find((f) => f.rel === r).t), `${r} evaluates`);
  const ft = files.find((f) => f.rel === 'core/frozen.test.mjs').t; assert.ok(!/loadDiverse|evaluateSections|scoreSystem/.test(ft), 'the frozen test no longer loads the full corpus'); assert.ok(/openFixtureSource/.test(ft));
});
test('owner-gated tests are SKIPPED by default (set NEXA_PROTECTED_EVAL only for an owner-authorised protected run)', { skip: PROTECTED_EVAL_ENABLED && 'protected evaluation explicitly enabled' }, () => {
  assert.equal(process.env.NEXA_PROTECTED_EVAL === 'owner-authorized', false);
});
