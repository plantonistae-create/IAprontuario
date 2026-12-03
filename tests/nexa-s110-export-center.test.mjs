// S11.0 — export center: JSONL + manifest + hashes + authorship + purpose gate. Synthetic only; writes into a temp dir.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { exportEncounters, verifyExport, gatePurpose } from '../scripts/s110-export-center.mjs';
import { payloadDigest } from '../scripts/s103-core-view.mjs';
const ex = JSON.parse(fs.readFileSync(new URL('../contracts/nexa-core/examples/radar-events.synthetic.json', import.meta.url), 'utf8'));
const SALT = 'synthetic-salt-0123456789';
function chainOf(items, enc) { let parent = null; return items.map(([kind, payload], i) => { const payload_digest = payloadDigest(payload), record_digest = payloadDigest({ kind, payload_digest, parent }); const r = { seq: i + 1, encounter_id: enc, kind, payload, payload_digest, parent_digest: parent, record_digest, recorded_at: '2026-12-02T10:0' + i + ':00Z' }; parent = record_digest; return r; }); }
const items = () => [['transcript_provisional', { text: 'Paciente: Nego febre.', source: 'realtime_radar_live', text_digest: 'd1' }], ['transcript_final', { text: 'Paciente: Nego febre.', source: 'server_transcription', text_digest: 'd2' }],
  ['clinical_fields', { fields: { hda: 'Tosse.' }, fields_digest: 'f1' }], ['physician_edit', { field: '*', fields: { hda: 'Tosse produtiva.' }, before_digest: 'f1', after_digest: 'f2' }], ...ex.events.map((e) => ['radar', e])];
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'exp-'));
const two = () => [{ chain: chainOf(items(), 'aaaaaaaa-0000-4000-8000-0000000000a1'), owner_id: 'owner-A-real-uuid-1111' }, { chain: chainOf(items(), 'bbbbbbbb-0000-4000-8000-0000000000b2'), owner_id: 'owner-B-real-uuid-2222' }];
test('export writes JSONL + manifest; verification passes; hashes, row counts and author pseudonyms are consistent', () => {
  const dir = tmp(), m = exportEncounters(two(), { salt: SALT, outDir: dir, createdAt: '2026-12-02T12:00:00Z', provenance: { engine_version: 's110', provider: 'local_rule' } });
  assert.equal(m.purpose, 'inspection'); assert.equal(m.encounters.length, 2); assert.notEqual(m.encounters[0].author, m.encounters[1].author); assert.match(m.encounters[0].author, /^doc_[0-9a-f]{16}$/);
  assert.equal(m.files[0].rows, Object.values(m.counts).reduce((a, b) => a + b, 0)); assert.equal(m.training_eligible_rows, 0); assert.equal(m.identifiers_exported, false);
  const v = verifyExport(dir); assert.deepEqual(v.reasons, []); assert.equal(v.ok, true);
  assert.ok(!fs.readFileSync(path.join(dir, 'export.jsonl'), 'utf8').includes('owner-A-real-uuid'), 'raw owner id never exported');
});
test('deterministic: same input -> same bytes and same manifest hash', () => {
  const a = tmp(), b = tmp(); const m1 = exportEncounters(two(), { salt: SALT, outDir: a, createdAt: 'x' }), m2 = exportEncounters(two(), { salt: SALT, outDir: b, createdAt: 'x' });
  assert.equal(m1.manifest_sha256, m2.manifest_sha256); assert.equal(fs.readFileSync(path.join(a, 'export.jsonl'), 'utf8'), fs.readFileSync(path.join(b, 'export.jsonl'), 'utf8'));
});
test('tamper detection: altered row, altered manifest, deleted row, flipped eligibility, injected identifier', () => {
  const mk = () => { const d = tmp(); exportEncounters(two(), { salt: SALT, outDir: d }); return d; }, f = (d) => path.join(d, 'export.jsonl');
  let d = mk(); fs.writeFileSync(f(d), fs.readFileSync(f(d), 'utf8').replace('Nego febre', 'Tenho febre')); assert.ok(verifyExport(d).reasons.some((r) => /sha256 mismatch/.test(r)));
  d = mk(); const m = JSON.parse(fs.readFileSync(path.join(d, 'manifest.json'), 'utf8')); m.counts.radar = 999; fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(m)); assert.ok(verifyExport(d).reasons.some((r) => /self-hash/.test(r)));
  d = mk(); fs.writeFileSync(f(d), fs.readFileSync(f(d), 'utf8').split('\n').slice(1).join('\n')); assert.equal(verifyExport(d).ok, false);
  d = mk(); fs.writeFileSync(f(d), fs.readFileSync(f(d), 'utf8').replace('"training_eligible":false', '"training_eligible":true')); assert.equal(verifyExport(d).ok, false);
  d = mk(); fs.appendFileSync(f(d), JSON.stringify({ view: 'asr', owner_id: 'leak', training_eligible: false, label: null, adjudication: null }) + '\n'); assert.equal(verifyExport(d).ok, false);
});
test('purpose gate: training is ALWAYS refused; synthetic_evaluation needs an unexpired, unrevoked grant; unknown purposes refused', () => {
  assert.throws(() => exportEncounters(two(), { salt: SALT, outDir: tmp(), purpose: 'training' }), (e) => e.code === 'TRAINING_NOT_AUTHORIZED');
  assert.throws(() => exportEncounters(two(), { salt: SALT, outDir: tmp(), purpose: 'training', grant: { purpose: 'training', scope: 'synthetic', revoked: false, granted_by: 'x', expires_at: '2999-01-01' } }), (e) => e.code === 'TRAINING_NOT_AUTHORIZED', 'even a grant cannot enable training in this tool');
  assert.throws(() => gatePurpose('synthetic_evaluation', null), (e) => e.code === 'GRANT_REQUIRED');
  assert.throws(() => gatePurpose('synthetic_evaluation', { purpose: 'synthetic_evaluation', scope: 'synthetic', revoked: true, granted_by: 'x', expires_at: '2999-01-01' }), (e) => e.code === 'GRANT_REQUIRED');
  assert.throws(() => gatePurpose('synthetic_evaluation', { purpose: 'synthetic_evaluation', scope: 'synthetic', revoked: false, granted_by: 'x', expires_at: '2000-01-01' }), (e) => e.code === 'GRANT_REQUIRED', 'expired');
  assert.equal(gatePurpose('synthetic_evaluation', { purpose: 'synthetic_evaluation', scope: 'synthetic', revoked: false, granted_by: 'x', expires_at: '2999-01-01' }).basis, 'explicit_grant');
  assert.throws(() => gatePurpose('marketing'), (e) => e.code === 'UNKNOWN_PURPOSE');
  assert.equal(fs.existsSync(path.join(os.tmpdir(), 'never-written')), false);
});
test('an unverified or broken chain is refused before anything is written', () => {
  const dir = tmp(), bad = two(); bad[0].chain[1].payload = { text: 'altered' };
  assert.throws(() => exportEncounters(bad, { salt: SALT, outDir: dir }), /CHAIN_NOT_VERIFIED/); assert.equal(fs.existsSync(path.join(dir, 'manifest.json')), false);
  assert.throws(() => exportEncounters(two(), { salt: 'short', outDir: dir }), /PSEUDONYM_SALT_REQUIRED/);
});
test('traceability: one export links original transcript, physician edit, clinical fields and Radar events of an encounter by seq and record digest', () => {
  const dir = tmp(); exportEncounters([two()[0]], { salt: SALT, outDir: dir });
  const rows = fs.readFileSync(path.join(dir, 'export.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  assert.ok(new Set(rows.map((r) => r.view)).size >= 3); assert.equal(new Set(rows.map((r) => r.encounter)).size, 1);
  assert.ok(rows.every((r) => /^[0-9a-f]{64}$/.test(r.record_digest) && Number.isInteger(r.seq)));
  assert.ok(rows.some((r) => r.view === 'asr' && r.stage === 'transcript_final') && rows.some((r) => r.view === 'clinical') && rows.some((r) => r.view === 'radar' && r.event === 'physician_response'));
});
