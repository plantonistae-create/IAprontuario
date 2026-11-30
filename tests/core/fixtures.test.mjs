import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateFixtures, fixturesJsonl, FIXTURE_COUNT } from '../../core/fixtures/generate.mjs';
import { sha256 } from '../../core/lib/util.mjs';
import { extractCritical, CATEGORIES } from '../../core/lexicon/critical.mjs';
import { validateCaptureRecord } from '../../core/schemas/capture-record.mjs';
import { CORE, loadFixtures } from './helpers.mjs';

// Pinned digest of the checked-in fixture file. Changing the generator or the file requires a conscious update here.
const PINNED_SHA256 = '6abe92df824920904e827246373d589737100cdbeed8f7b7d9ceb45a98c172a6';

test('fixtures: checked-in JSONL equals regenerated output and matches the pinned digest', () => {
  const onDisk = readFileSync(join(CORE, 'fixtures', 'synthetic-consultations.jsonl'), 'utf8');
  assert.equal(onDisk, fixturesJsonl(), 'checked-in file is the deterministic generator output');
  assert.equal(sha256(onDisk), PINNED_SHA256);
  assert.equal(readFileSync(join(CORE, 'fixtures', 'synthetic-consultations.sha256'), 'utf8').trim(), PINNED_SHA256);
  assert.equal(fixturesJsonl(), fixturesJsonl(), 'deterministic');
  assert.notEqual(fixturesJsonl('another-seed'), onDisk, 'seed matters');
});
test('fixtures: >=40 valid, uniquely-identified, synthetic records with ground truth and groups', () => {
  const fx = loadFixtures();
  assert.ok(fx.length >= 40); assert.equal(fx.length, FIXTURE_COUNT); assert.equal(generateFixtures().length, FIXTURE_COUNT);
  assert.equal(new Set(fx.map((r) => r.record_id)).size, fx.length);
  for (const r of fx) { assert.equal(validateCaptureRecord(r).ok, true, r.record_id); assert.equal(r.synthetic, true); assert.equal(r.label_status, 'synthetic_ground_truth'); assert.ok(r.turns.length >= 8); assert.equal(r.text, r.turns.map((t) => t.text).join(' ')); }
  const groups = new Map(); for (const r of fx) groups.set(r.group_id, (groups.get(r.group_id) ?? 0) + 1);
  assert.ok([...groups.values()].some((n) => n === 2) && groups.size < fx.length, 'some groups hold several encounters (needed for group-aware splitting tests)');
});
test('fixtures cover negations, doses, allergies (present/negated), numbers, diarized turns, distractor drugs', () => {
  const fx = loadFixtures(), tot = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  for (const r of fx) { const e = extractCritical(r.text); for (const c of CATEGORIES) tot[c] += e[c].length; }
  for (const c of CATEGORIES) assert.ok(tot[c] >= 30, `${c}=${tot[c]}`);
  assert.ok(Object.values(tot).reduce((a, b) => a + b, 0) >= 150, 'S7.6 minimum critical-token volume');
  assert.ok(fx.some((r) => r.labels.alergias.some((a) => a.status === 'negada')) && fx.some((r) => r.labels.alergias.some((a) => a.status === 'presente')));
  assert.ok(fx.filter((r) => r.labels.nao_usa.length).length >= 15, 'distractor drug names');
  assert.ok(fx.every((r) => r.labels.medicacoes.length >= 1 && r.labels.medicacoes.every((m) => m.dose && m.unidade)));
  assert.ok(fx.every((r) => !r.labels.nao_usa.some((n) => r.labels.medicacoes.some((m) => m.nome === n))), 'distractors are never also current meds');
  assert.ok(fx.every((r) => r.turns.some((t) => t.speaker === 'medico') && r.turns.some((t) => t.speaker === 'paciente')));
  assert.ok(fx.every((r) => /^(own|enc|grp|syn)-/.test(r.owner + r.encounter + r.group_id + r.record_id) === true));
});
