import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorld } from '../../preservation/sim/world.mjs';
import * as sep from '../../preservation/separation.mjs';
import { readManifest } from '../../preservation/manifest.mjs';
import { buildDataset } from '../../core/dataset/pipeline.mjs';
import { validateCaptureRecord } from '../../core/schemas/capture-record.mjs';
import { validateGrant } from '../../core/schemas/rights-grant.mjs';
import { evaluateRights } from '../../core/dataset/rights-gate.mjs';
import { AuditLog } from '../../preservation/audit.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SALT = 'unit-test-salt-0123456789';

async function everything() {
  const w = await createWorld({ seed: 'sep' }), s = await w.openSession(1); for (let q = 0; q < 3; q++) await w.add(s, q); await s.session.seal(3); await s.replicator.drain();
  const { report } = await w.recoverRemoteOnly(s);
  const audit = new AuditLog({ salt: 'audit-salt-0123456789', clock: w.clock }); audit.append({ actor: 'u', action: 'scrub' });
  const recs = [...await readManifest(w.raw.a, s.handle), sep.makePreservationRecord({ handle: s.handle, chunkCount: 3, sealed: true }), report, ...audit.entries];
  return { w, s, recs };
}

test('preservation records carry NO training/evaluation/export/secondary-use rights and no grants', async () => {
  const { recs } = await everything(); const pr = recs.find((r) => r.schema_version === 'nexa-pres-record-v1');
  assert.deepEqual(pr.rights, { training: false, evaluation: false, export: false, secondary_use: false }); assert.deepEqual(pr.grants, []); assert.equal(pr.purpose, 'assistential_preservation');
  assert.throws(() => { 'use strict'; pr.rights.training = true; }, TypeError); assert.equal(Object.isFrozen(pr), true);
  const init = recs.find((r) => r.type === 'init'); assert.deepEqual(init.body.rights, pr.rights);
});
test('nothing the preservation module produces is accepted by core as a capture record, a grant, or training data', async () => {
  const { recs } = await everything();
  for (const r of recs) { assert.equal(validateCaptureRecord(r).ok, false); assert.equal(validateGrant(r).ok, false); }
  const out = buildDataset(recs, { seed: 's', salt: SALT, grants: [], requireSynthetic: false, now: new Date('2026-06-01T00:00:00Z') });
  assert.equal(out.quality.records_out, 0, 'zero training/validation/test rows'); for (const sp of ['train', 'validation', 'test']) assert.equal(out.rows[sp].length, 0);
  assert.equal(out.quarantine.length, recs.length, 'every preservation artifact is quarantined as SCHEMA_INVALID'); assert.ok(out.quarantine.every((q) => q.reasons[0].code === 'SCHEMA_INVALID'));
});
test('even a core-valid record built FROM preservation data stays blocked: rights must come from a separate grant', async () => {
  const { recs } = await everything(), pr = recs.find((r) => r.schema_version === 'nexa-pres-record-v1');
  const asCapture = { schema_version: 'nexa-core-capture-record-v1', record_id: 'rec-from-pres', owner: 'own-x', encounter: 'enc-x', group_id: 'grp-x', synthetic: false, modality: 'text', source_policy: 'physician_authorized', language: 'pt-BR', text: 'texto clinico sintetico de teste', label_status: 'physician_corrected', provenance: { provider: 'p', model: 'm', model_version: '1', pipeline_version: 'v1' }, created_at: '2026-01-01T00:00:00Z' };
  assert.equal(validateCaptureRecord(asCapture).ok, true, 'fixture is core-valid');
  const out = buildDataset([asCapture], { seed: 's', salt: SALT, grants: [], requireSynthetic: false, now: new Date('2026-06-01T00:00:00Z') });
  assert.ok(JSON.stringify(out).includes('RIGHTS_BLOCKED') || JSON.stringify(out).includes('RIGHTS_NO_GRANT'), 'blocked by the rights gate');
  for (const purpose of ['training', 'evaluation']) { const r = evaluateRights(asCapture, { task: 'structuring', purpose }, [pr, ...(pr.grants)]); assert.equal(r.allowed, false); assert.deepEqual(r.reasons, ['RIGHTS_NO_GRANT']); }
});
test('the module surface has no way to mint rights, datasets or exports', () => {
  for (const name of Object.keys(sep)) assert.ok(!/train|dataset|export|grant|issue/i.test(name.replace('issueDeleteGuard', '')), name);
  const src = (f) => readFileSync(join(root, 'preservation', f), 'utf8');
  for (const f of readdirSync(join(root, 'preservation')).filter((x) => x.endsWith('.mjs'))) assert.ok(!/from ['"][^'"]*\/core\//.test(src(f)), `${f} must not import core/`);
  for (const f of ['manifest.mjs', 'recovery.mjs', 'replicator.mjs', 'session.mjs', 'retention.mjs', 'audit.mjs', 'separation.mjs']) assert.ok(!/rights-grant|issueSyntheticGrants|nexa-core-rights-grant/.test(src(f)), f);
});
test('recovery output is assistential-only and marked as such', async () => {
  const { w, s } = await everything(); const { report } = await w.recoverRemoteOnly(s); assert.match(report.rights, /assistential preservation only/);
});
