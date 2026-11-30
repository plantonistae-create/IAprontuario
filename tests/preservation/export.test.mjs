import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVendorWorld } from './fakes/vendor-world.mjs';
import * as exp from '../../preservation/export/assistential-export.mjs';
import { recoverWithCustody } from '../../preservation/custody/service.mjs';
import { AuditLog } from '../../preservation/audit.mjs';
import { buildDataset } from '../../core/dataset/pipeline.mjs';
import { validateCaptureRecord } from '../../core/schemas/capture-record.mjs';
import { validateGrant } from '../../core/schemas/rights-grant.mjs';
import { evaluateRights } from '../../core/dataset/rights-gate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), SALT = 'export-salt-0123456789', NOW = new Date('2026-06-01T00:00:00Z');
const walk = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
async function recovered(seed = 'ex') {
  const w = createVendorWorld({ seed }), s = await w.open('dev-A', 'ses-ex'); await w.fill(s, 4);
  const r = await recoverWithCustody({ providers: { primary: w.primary, secondary: w.secondary }, handle: s.handle, custodians: [], owner: w.ownerUnwrap(), principal: 'dev-C' }); return { w, s, r };
}
const auth = (w, o = {}) => exp.authorizeAssistentialExport({ owner: 'own-vw', requester: 'dr-ana', approver: 'dpo-bia', reason: 'continuity of care request', issuedAtMs: w.clock.now(), ...o });

test('authorization: only assistential care, two different people, a stated reason, a bounded window', async () => {
  const { w } = await recovered();
  for (const purpose of ['training', 'evaluation', 'research', 'marketing', 'secondary_use']) assert.throws(() => auth(w, { purpose }), { code: 'EXPORT_PURPOSE_NOT_ALLOWED' });
  assert.throws(() => auth(w, { approver: 'dr-ana' }), { code: 'EXPORT_TWO_PERSON_REQUIRED' }); assert.throws(() => auth(w, { reason: '' }), { code: 'EXPORT_REASON_REQUIRED' });
  assert.throws(() => auth(w, { ttlMs: 30 * 86_400_000 }), { code: 'EXPORT_BAD_WINDOW' }); assert.ok(Object.isFrozen(auth(w)));
});
test('export refuses: forged/unissued authorization, other owner, expired window, not-yet-valid, incomplete source (unless explicit), missing key', async () => {
  const { w, r } = await recovered(), audit = new AuditLog({ salt: 'exp-audit-0123456789012', clock: w.clock }), base = { recovered: r, clock: w.clock, auditSalt: SALT, audit };
  const forged = Object.freeze({ kind: 'assistential-export-authorization', owner: 'own-vw', requester: 'a', approver: 'b', purpose: 'assistential_care', reason: 'x'.repeat(8), issued_at: 0, expires_at: 9e15 });
  assert.throws(() => exp.buildAssistentialExport({ ...base, authorization: forged }), { code: 'EXPORT_NOT_AUTHORIZED' }); assert.throws(() => exp.buildAssistentialExport({ ...base, authorization: undefined }), { code: 'EXPORT_NOT_AUTHORIZED' });
  assert.throws(() => exp.buildAssistentialExport({ ...base, authorization: auth(w, { owner: 'someone-else' }) }), { code: 'EXPORT_OWNER_MISMATCH' });
  const a = auth(w, { ttlMs: 3_600_000 }); w.clock.advance(2 * 3_600_000); assert.throws(() => exp.buildAssistentialExport({ ...base, authorization: a }), { code: 'EXPORT_AUTHORIZATION_EXPIRED' });
  const future = auth(w, { issuedAtMs: w.clock.now() + 10_000 }); assert.throws(() => exp.buildAssistentialExport({ ...base, authorization: future }), { code: 'EXPORT_AUTHORIZATION_EXPIRED' });
  const partial = { ...r, report: { ...r.report, complete: false, missing: [3] } }; assert.throws(() => exp.buildAssistentialExport({ ...base, recovered: partial, authorization: auth(w) }), { code: 'EXPORT_SOURCE_INCOMPLETE' });
  assert.equal(exp.buildAssistentialExport({ ...base, recovered: partial, authorization: auth(w), allowPartial: true }).manifest.complete, false);
  assert.throws(() => exp.buildAssistentialExport({ ...base, recovered: { report: r.report, data: new Map(), ctx: null }, authorization: auth(w) }), { code: 'EXPORT_NO_KEY_OR_CONTEXT' });
  assert.ok(audit.verify().ok); assert.ok(audit.entries.filter((e) => e.action === 'export_refused').length >= 6);
});
test('package: human readable, owner-scoped, byte-exact audio, verifiable; any tamper/rights escalation/unlisted file is detected; audited without clinical content', async () => {
  const { w, s, r } = await recovered(), audit = new AuditLog({ salt: 'exp-audit-0123456789012', clock: w.clock, forbid: ['own-vw'] });
  const pkg = exp.buildAssistentialExport({ authorization: auth(w), recovered: r, clock: w.clock, auditSalt: SALT, audit }), m = pkg.manifest;
  assert.deepEqual([...pkg.files.keys()], ['audio/chunk-000000.bin', 'audio/chunk-000001.bin', 'audio/chunk-000002.bin', 'audio/chunk-000003.bin', 'LEIAME.txt', 'MANIFEST.json']);
  for (const [seq, pt] of s.plain) assert.ok(pkg.files.get(`audio/chunk-${String(seq).padStart(6, '0')}.bin`).equals(pt));
  assert.equal(m.purpose, 'assistential_export'); assert.deepEqual(m.rights, { training: false, evaluation: false, export: false, secondary_use: false }); assert.deepEqual(m.grants, []); assert.ok(m.restrictions.includes('no_model_training'));
  const txt = pkg.files.get('LEIAME.txt').toString(); assert.match(txt, /NAO AUTORIZA treinamento/); assert.match(txt, /DOES NOT AUTHORISE training/); assert.match(txt, /continuidade do cuidado/);
  assert.deepEqual(exp.verifyExportPackage(pkg.files), { ok: true, chunks: 4 });
  const mut = (fn) => { const f = new Map([...pkg.files].map(([k, v]) => [k, Buffer.from(v)])); fn(f); return exp.verifyExportPackage(f); };
  assert.equal(mut((f) => { f.get('audio/chunk-000002.bin')[0] ^= 1; }).code, 'FILE_TAMPERED'); assert.equal(mut((f) => f.delete('audio/chunk-000001.bin')).code, 'FILE_MISSING'); assert.equal(mut((f) => f.set('audio/chunk-000099.bin', Buffer.from('x'))).code, 'UNLISTED_FILE');
  assert.equal(mut((f) => { const j = JSON.parse(f.get('MANIFEST.json')); j.rights.training = true; f.set('MANIFEST.json', Buffer.from(JSON.stringify(j))); }).code, 'RIGHTS_ESCALATION');
  assert.equal(mut((f) => { const j = JSON.parse(f.get('MANIFEST.json')); j.grants = [{ x: 1 }]; f.set('MANIFEST.json', Buffer.from(JSON.stringify(j))); }).code, 'RIGHTS_ESCALATION');
  assert.equal(mut((f) => { const j = JSON.parse(f.get('MANIFEST.json')); j.owner = 'other'; f.set('MANIFEST.json', Buffer.from(JSON.stringify(j))); }).code, 'MANIFEST_TAMPERED');
  assert.ok(audit.verify().ok); assert.equal(audit.entries.at(-1).action, 'export_made'); assert.ok(!JSON.stringify(audit.entries).includes('dr-ana'));
});

test('SEPARATION: nothing in an assistential export is accepted by core as a capture record, grant or training row; every artifact is quarantined', async () => {
  const { w, r } = await recovered(), pkg = exp.buildAssistentialExport({ authorization: auth(w), recovered: r, clock: w.clock, auditSalt: SALT }), arts = [pkg.manifest, ...pkg.manifest.files, { name: 'LEIAME.txt', text: pkg.files.get('LEIAME.txt').toString() }];
  for (const a of arts) { assert.equal(validateCaptureRecord(a).ok, false); assert.equal(validateGrant(a).ok, false); }
  const out = buildDataset(arts, { seed: 's', salt: 'core-salt-0123456789', grants: [], requireSynthetic: false, now: NOW }); assert.equal(out.quality.records_out, 0); for (const sp of ['train', 'validation', 'test']) assert.equal(out.rows[sp].length, 0); assert.equal(out.quarantine.length, arts.length);
  // even handing the package's own "rights" and "grants" fields to the gate as if they were grants grants nothing
  const rec = { schema_version: 'nexa-core-capture-record-v1', record_id: 'rec-from-export', owner: 'own-vw', encounter: r.ctx.encounter, group_id: 'grp-x', synthetic: false, modality: 'text', source_policy: 'physician_authorized', language: 'pt-BR', text: 'texto clinico sintetico de teste', label_status: 'physician_corrected', provenance: { provider: 'p', model: 'm', model_version: '1', pipeline_version: 'v1' }, created_at: '2026-01-01T00:00:00Z' };
  assert.equal(validateCaptureRecord(rec).ok, true, 'fixture is core-valid');
  for (const purpose of ['training', 'evaluation']) { const e = evaluateRights(rec, { task: 'structuring', purpose }, [pkg.manifest, ...pkg.manifest.grants, pkg.manifest.rights, pkg.manifest.authorization], NOW); assert.equal(e.allowed, false); assert.deepEqual(e.reasons, ['RIGHTS_NO_GRANT']); }
  const blocked = buildDataset([rec], { seed: 's', salt: 'core-salt-0123456789', grants: [], requireSynthetic: false, now: NOW }); assert.equal(blocked.quality.records_out, 0); assert.ok(JSON.stringify(blocked).includes('RIGHTS_'));
});
test('SEPARATION: a record derived from the export becomes usable ONLY with a separate, valid, unexpired, unrevoked, purpose-exact core grant (training != evaluation, expiry and revocation honoured)', async () => {
  const { w, r } = await recovered(), pkg = exp.buildAssistentialExport({ authorization: auth(w), recovered: r, clock: w.clock, auditSalt: SALT });
  const rec = { schema_version: 'nexa-core-capture-record-v1', record_id: 'rec-from-export', owner: pkg.manifest.owner, encounter: pkg.manifest.encounter, group_id: 'grp-x', synthetic: false, modality: 'text', source_policy: 'physician_authorized', language: 'pt-BR', text: 'texto clinico sintetico de teste', label_status: 'physician_corrected', provenance: { provider: 'p', model: 'm', model_version: '1', pipeline_version: 'v1' }, created_at: '2026-01-01T00:00:00Z' };
  const grant = (o = {}) => ({ schema_version: 'nexa-core-rights-grant-v1', grant_id: 'g-1', owner: rec.owner, encounter: rec.encounter, task: 'structuring', purpose: 'evaluation', modality: 'text', source_policy: 'physician_authorized', revision: 1, issued_at: '2026-01-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', revoked_at: null, authorized_by: 'owner-signed-consent-2026-01', basis: 'separate written consent for evaluation', ...o });
  assert.equal(validateGrant(grant()).ok, true);
  const ev = (grants, purpose, now = NOW) => evaluateRights(rec, { task: 'structuring', purpose }, grants, now);
  assert.equal(ev([], 'evaluation').allowed, false); assert.equal(ev([grant()], 'evaluation').allowed, true, 'a SEPARATE valid grant is what allows it');
  assert.equal(ev([grant()], 'training').allowed, false, 'evaluation grant does not imply training'); assert.equal(ev([grant({ purpose: 'training' })], 'evaluation').allowed, false);
  assert.deepEqual(ev([grant({ revoked_at: '2026-03-01T00:00:00Z' })], 'evaluation').reasons, ['RIGHTS_REVOKED']); assert.deepEqual(ev([grant()], 'evaluation', new Date('2028-01-01T00:00:00Z')).reasons, ['RIGHTS_EXPIRED']);
  assert.equal(ev([grant({ owner: 'someone-else' })], 'evaluation').allowed, false, 'grant for another owner'); assert.equal(ev([grant({ encounter: 'enc-other' })], 'evaluation').allowed, false, 'grant for another encounter');
  const ok = buildDataset([rec], { seed: 's', salt: 'core-salt-0123456789', grants: [grant({ purpose: 'training' }), grant({ grant_id: 'g-2', purpose: 'evaluation' })], requireSynthetic: false, now: NOW }); assert.ok(ok.quality.records_out >= 1, 'with separate grants the SAME record flows through core');
  assert.equal(JSON.stringify(pkg.manifest).includes('"grants":[]'), true, 'and the export manifest still carries no grant: rights live outside preservation');
});
test('static: export/preservation never import core/, never name training/dataset/grant/evaluation APIs, and have no way to mint a core grant', () => {
  const pdir = join(root, 'preservation'), files = walk(pdir).filter((f) => f.endsWith('.mjs'));
  for (const f of files) { const src = readFileSync(f, 'utf8'); assert.ok(!/from ['"][^'"]*\/core\//.test(src), `${f} imports core/`); assert.ok(!/rights-grant|issueSyntheticGrants|nexa-core-rights-grant|evaluateRights/.test(src.replace(/\/\/.*$/gm, '')), `${f} touches the rights machinery`); }
  for (const name of Object.keys(exp)) assert.ok(!/train|dataset|grant|evaluat|issue/i.test(name), name);
});
