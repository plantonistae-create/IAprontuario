import test from 'node:test';
import assert from 'node:assert/strict';
import { createVendorWorld } from './fakes/vendor-world.mjs';
import { runProviderContract } from './provider-contract.mjs';
import { makeMemory, makeS3Memory, PRINCIPALS, s3Config } from './fakes/factories.mjs';
import { ProtectedProvider, AnchorWitness, anchorHead } from '../../preservation/protection/guarded.mjs';
import { Sentinel, restoreFromVersions, expectedFromManifest } from '../../preservation/protection/sentinel.mjs';
import { S3LikeProvider } from '../../preservation/adapters/s3-like.mjs';
import { memoryTransport } from '../../preservation/adapters/fakes/s3-fake.mjs';
import { readManifest, verifyManifest, manifestKey, encodeRecord } from '../../preservation/manifest.mjs';
import { recoverWithCustody, cryptoReadback } from '../../preservation/custody/service.mjs';
import { chunkKey } from '../../preservation/replicator.mjs';
import { RetentionManager } from '../../preservation/retention.mjs';
import { AuditLog } from '../../preservation/audit.mjs';
import { issueDeleteGuard, MemoryProvider } from '../../preservation/providers.mjs';
import { sha256, FakeClock } from '../../preservation/util.mjs';

const DAY = 86_400_000, B = (s) => Buffer.from(s), G = () => issueDeleteGuard({ tombstoneId: 't' });
const mkWorld = (o = {}) => createVendorWorld({ s3Principal: 'app', s3Cfg: { retention: { mode: 'COMPLIANCE', days: 365 } }, ...o });
const opsOf = (w) => new S3LikeProvider(s3Config(w.clock), memoryTransport(w.s3.fake, 'ops'));
const rawApp = (w) => memoryTransport(w.s3.fake, 'app'); // what a compromised client process can do: speak to the transport with the app credential, bypassing every client-side check
const providersOf = (w) => ({ primary: w.primary, secondary: w.secondary });

runProviderContract('protected(memory)', async () => { const clock = new FakeClock(); return { provider: new ProtectedProvider(new MemoryProvider('m'), { clock }) }; }, { immutable: true });
runProviderContract('protected(s3-like,versioned)', async () => { const s = makeS3Memory({ clock: new FakeClock() }); return { provider: new ProtectedProvider(s.provider, { clock: s.clock, overwrite: 'versioned' }) }; });

test('immutable by default: overwrite is refused client-side; "versioned" mode is only allowed on stores that keep versions', async () => {
  const clock = new FakeClock(), p = new ProtectedProvider(new MemoryProvider('m'), { clock }); await p.put('c/h/1', B('orig'));
  await assert.rejects(p.put('c/h/1', B('evil'), { overwrite: true }), { code: 'IMMUTABLE_OVERWRITE_REFUSED' }); await assert.rejects(p.put('c/h/1', B('evil')), { code: 'EXISTS_DIFFERENT' });
  assert.equal((await p.get('c/h/1')).toString(), 'orig'); assert.throws(() => new ProtectedProvider(new MemoryProvider('m'), { clock, overwrite: 'versioned' }), { code: 'BAD_CONFIG' });
});
test('COMPROMISED CLIENT: raw DELETE on every object only adds delete markers; every byte is still there and is restored from versions; the real client-side guard is irrelevant', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 8); const t = rawApp(w), keys = w.s3.fake.rawKeys();
  for (const k of keys) assert.equal((await t.request({ method: 'DELETE', path: `/nexa-pres/${k}` })).status, 204);
  assert.equal((await w.primary.list('')).length, 0, 'the app sees an empty bucket'); assert.equal((await w.primary.get(chunkKey(s.handle, 0))), null);
  const direct = await recoverWithCustody({ providers: { primary: w.primary }, handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(direct.report.complete, false, 'from the primary alone the session looks destroyed');
  const viaSecondary = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(viaSecondary.report.complete, true, 'second independent store untouched');
  const r = await restoreFromVersions({ provider: w.primary, handle: s.handle }); assert.deepEqual(r.chunks_unrecoverable, []); assert.ok(r.manifest_restored.length > 0);
  const after = await recoverWithCustody({ providers: { primary: w.primary }, handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(after.report.complete, true);
  for (const [seq, pt] of s.plain) assert.ok(after.data.get(seq).equals(pt));
});
test('COMPROMISED CLIENT: raw overwrite with garbage creates a new version only; digest/crypto readback flags it and restore-from-versions repairs it', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 5); const t = rawApp(w);
  for (const seq of [1, 3]) assert.equal((await t.request({ method: 'PUT', path: `/nexa-pres/${chunkKey(s.handle, seq)}`, body: B('RANSOMED') })).status, 200);
  const bad = await cryptoReadback({ provider: w.primary, handle: s.handle, dek: s.dek, ids: s.ids }); assert.deepEqual(bad.digest_mismatch, [1, 3]);
  assert.equal((await w.primary.listVersions(chunkKey(s.handle, 1))).length, 2);
  const r = await restoreFromVersions({ provider: w.primary, handle: s.handle }); assert.deepEqual(r.chunks_restored, [1, 3]);
  assert.equal((await cryptoReadback({ provider: w.primary, handle: s.handle, dek: s.dek, ids: s.ids })).all_ok, true);
});
test('COMPROMISED CLIENT cannot destroy history: delete-version needs a permission it lacks; even the operator is stopped by COMPLIANCE object lock until expiry', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 3); const t = rawApp(w), k = chunkKey(s.handle, 0), v = w.s3.fake.rawVersions(k)[0];
  const r = await t.request({ method: 'DELETE', path: `/nexa-pres/${k}?versionId=${v.versionId}` }); assert.equal(r.status, 403); assert.match(r.body.toString(), /delete-version permission/);
  const ops = opsOf(w); await assert.rejects(ops.purgeVersion(k, v.versionId, G()), { message: /RETENTION_COMPLIANCE/ });
  // shortening the retention is refused too, so "ransomware sets retain-until to yesterday" fails
  const sh = await memoryTransport(w.s3.fake, 'ops').request({ method: 'PUT', path: `/nexa-pres/${k}?retention`, headers: { 'x-amz-object-lock-mode': 'COMPLIANCE', 'x-amz-object-lock-retain-until-date': new Date(w.clock.now() + DAY).toISOString() } }); assert.equal(sh.status, 403);
  w.clock.advance(366 * DAY); assert.equal(await ops.purgeVersion(k, v.versionId, G()), true, 'only after the lock expires and with the guard');
});
test('MANIFEST ROLLBACK/TRUNCATION: attacker deletes tail records on one provider; external anchor + second provider detect it; versions repair it', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 6); const witness = new AnchorWitness({ clock: w.clock });
  const recs = await readManifest(w.primary, s.handle); const receipt = anchorHead(witness, s.handle, recs); assert.ok(AnchorWitness.verifyReceipt(receipt, witness.pub)); const anchor = witness.anchorFor(s.handle);
  const t = rawApp(w); for (let i = recs.length - 3; i < recs.length; i++) await t.request({ method: 'DELETE', path: `/nexa-pres/${manifestKey(s.handle, i)}` });
  const trunc = await readManifest(w.primary, s.handle); assert.equal(trunc.length, recs.length - 3);
  assert.equal(verifyManifest(trunc, { handle: s.handle }).ok, true, 'a truncated chain is internally VALID: without an anchor nobody notices');
  const withAnchor = verifyManifest(trunc, { handle: s.handle, anchor }); assert.equal(withAnchor.ok, false); assert.equal(withAnchor.errors[0].code, 'TRUNCATED_OR_ROLLED_BACK');
  const rec = await recoverWithCustody({ providers: { primary: w.primary }, handle: s.handle, custodians: w.custodianList(), principal: 'dev-A', anchor }); assert.equal(rec.report.manifest.status, 'PARTIAL'); assert.equal(rec.report.complete, false);
  const ok = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A', anchor }); assert.equal(ok.report.complete, true, 'the untouched provider still satisfies the anchor');
  const fix = await restoreFromVersions({ provider: w.primary, handle: s.handle, anchor }); assert.equal(fix.anchor_reached, true); assert.deepEqual(fix.manifest_restored.length, 3);
  assert.equal(verifyManifest(await readManifest(w.primary, s.handle), { handle: s.handle, anchor }).ok, true);
});
test('MANIFEST FORK with a STOLEN SIGNING KEY on BOTH providers: the witness has the real head; the forked chain fails the anchor, and the witness refuses to anchor it', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 4); const witness = new AnchorWitness({ clock: w.clock }), recs = await readManifest(w.secondary, s.handle); anchorHead(witness, s.handle, recs);
  const { makeRecord } = await import('../../preservation/manifest.mjs'), forgedTail = makeRecord(s.signer, { handle: s.handle, index: 3, prev: recs[2].hash, type: 'chunk', body: { seq: 2, digest: sha256('evil'), size: 4 }, ts: 1 }); // attacker holds the signer
  const forked = [...recs.slice(0, 3), forgedTail]; assert.equal(verifyManifest(forked, { handle: s.handle }).ok, true, 'a re-signed fork is a perfectly valid chain on its own: only the external anchor can expose it');
  const chain = [...recs.slice(0, 3), forgedTail]; for (let i = 4; i < recs.length; i++) chain.push(makeRecord(s.signer, { handle: s.handle, index: i, prev: chain[i - 1].hash, type: recs[i].type, body: recs[i].body, ts: recs[i].ts })); // attacker re-signs the whole tail
  const forged2 = chain[3]; assert.equal(verifyManifest(chain, { handle: s.handle }).ok, true, 'full-length re-signed fork is valid by itself'); assert.equal(chain.length, recs.length);
  const v = verifyManifest(chain, { handle: s.handle, anchor: witness.anchorFor(s.handle) }); assert.equal(v.ok, false); assert.equal(v.errors[0].code, 'FORK');
  assert.throws(() => witness.publish({ handle: s.handle, index: recs.length - 1, hash: chain[recs.length - 1].hash }), { code: 'ANCHOR_FORK' }); assert.throws(() => witness.publish({ handle: s.handle, index: 3, hash: forged2.hash }), { code: 'ANCHOR_ROLLBACK' }); assert.throws(() => witness.publish({ handle: s.handle, index: 1, hash: recs[1].hash }), { code: 'ANCHOR_ROLLBACK' });
  assert.ok(AnchorWitness.verifyLog(witness.log)); const tampered = structuredClone(witness.log); tampered[0].index = 0; assert.equal(AnchorWitness.verifyLog(tampered), false);
  assert.equal(AnchorWitness.verifyReceipt({ ...witness.log[0], hash: sha256('z') }, witness.pub), false); assert.equal(AnchorWitness.verifyReceipt(witness.log[0], new AnchorWitness({ clock: w.clock }).pub), false, 'wrong witness key');
});
test('MASS-DELETE / MASS-OVERWRITE detection by the SENTINEL (read-only + freeze permission) freezes the bucket server-side mid-attack; the attacker is then locked out of writes and deletes', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 20); const audit = new AuditLog({ salt: 'sentinel-audit-0123456789', clock: w.clock });
  const sentinelStore = new S3LikeProvider(s3Config(w.clock), memoryTransport(w.s3.fake, 'sentinel')), recs = await readManifest(w.primary, s.handle), v = verifyManifest(recs, { handle: s.handle });
  const sentinel = new Sentinel({ provider: sentinelStore, clock: w.clock, audit, freeze: () => sentinelStore.setFrozen(true), thresholds: { maxMissing: 3, maxMismatch: 2, maxDeleteMarkers: 5, maxNewVersions: 5 } });
  const expected = expectedFromManifest(s.handle, v, recs); const base = await sentinel.sweep({ handle: s.handle, expected }); assert.deepEqual(base.reasons, []); assert.equal(sentinel.frozen, false);
  const t = rawApp(w), chunks = w.s3.fake.rawKeys().filter((k) => k.startsWith('c/'));
  for (const k of chunks.slice(0, 3)) await t.request({ method: 'DELETE', path: `/nexa-pres/${k}` });
  assert.deepEqual((await sentinel.sweep({ handle: s.handle, expected })).reasons, [], 'below threshold: no freeze (3 deletes)');
  for (const k of chunks.slice(3, 12)) await t.request({ method: 'DELETE', path: `/nexa-pres/${k}` }); // attack continues
  const hit = await sentinel.sweep({ handle: s.handle, expected }); assert.ok(hit.reasons.includes('mass_missing') && hit.reasons.includes('mass_delete_markers')); assert.equal(sentinel.frozen, true);
  const after = await t.request({ method: 'DELETE', path: `/nexa-pres/${chunks[15]}` }); assert.equal(after.status, 403); assert.match(after.body.toString(), /FROZEN/);
  assert.equal((await t.request({ method: 'PUT', path: '/nexa-pres/c/x/y', body: B('e') })).status, 403);
  assert.equal((await w.primary.get(chunks[15])) !== null, true, 'object survived; reads still work during freeze');
  assert.ok(audit.verify().ok); assert.equal(audit.entries.at(-1).action, 'freeze');
  await assert.rejects(sentinelStore.put('c/z/z', B('x')), { code: 'FORBIDDEN' }, 'the sentinel itself cannot write');
  await opsOf(w).setFrozen(false); assert.equal((await t.request({ method: 'PUT', path: '/nexa-pres/c/x/y', body: B('e') })).status, 200, 'operator lifted the freeze');
  // restore everything the attacker hid
  const r = await restoreFromVersions({ provider: opsOf(w), handle: s.handle }); assert.equal(r.chunks_restored.length, 12); assert.deepEqual(r.chunks_unrecoverable, []);
});
test('mass-OVERWRITE is detected by digest mismatch against the verified manifest (non-versioned secondary too)', async () => {
  const w = mkWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 10); let frozen = false;
  const recs = await readManifest(w.secondary, s.handle), exp = expectedFromManifest(s.handle, verifyManifest(recs, { handle: s.handle }), recs);
  const sen = new Sentinel({ provider: w.secondary, clock: w.clock, freeze: async () => { frozen = true; }, thresholds: { maxMismatch: 2 } });
  for (let i = 0; i < 4; i++) w.st.fake.rawSet(chunkKey(s.handle, i), B('encrypted-by-ransomware'));
  const r = await sen.sweep({ handle: s.handle, expected: exp }); assert.equal(r.mismatch.length, 4); assert.ok(r.reasons.includes('mass_overwrite')); assert.equal(frozen, true);
  const rec = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(rec.report.complete, true, 'primary copy heals recovery; the secondary is repaired by the replicator scrub below');
});
test('client-side ProtectedProvider: mass delete attempts and unauthorized attempts freeze the wrapper; writes/deletes refused, reads allowed; two-person unfreeze with cooldown', async () => {
  const clock = new FakeClock(), audit = new AuditLog({ salt: 'prot-audit-0123456789', clock }), inner = new MemoryProvider('m'), p = new ProtectedProvider(inner, { clock, audit, window: { ms: 60_000, maxDeletes: 3, maxOverwrites: 2, maxRefused: 3 }, unfreezeCooldownMs: 3_600_000 });
  for (let i = 0; i < 10; i++) await p.put(`c/h/${i}`, B(`x${i}`));
  for (let i = 0; i < 3; i++) await p.delete(`c/h/${i}`, G()); assert.equal(p.stats().frozen, false);
  await p.delete('c/h/3', G()); assert.equal(p.stats().frozen, true); assert.equal(p.stats().reason, 'mass_delete');
  await assert.rejects(p.delete('c/h/4', G()), { code: 'STORE_FROZEN' }); await assert.rejects(p.put('c/h/new', B('x')), { code: 'STORE_FROZEN' }); assert.equal((await p.get('c/h/5')).toString(), 'x5');
  assert.throws(() => p.approveUnfreeze('b'), { code: 'UNFREEZE_NOT_REQUESTED' }); p.requestUnfreeze('a'); assert.throws(() => p.approveUnfreeze('a'), { code: 'SECOND_AUTHORIZATION_REQUIRED' }); assert.throws(() => p.approveUnfreeze('b'), { code: 'COOLDOWN_NOT_ELAPSED' });
  clock.advance(3_600_001); p.approveUnfreeze('b'); await p.put('c/h/new', B('x')); assert.equal(p.stats().frozen, false);
  for (let i = 0; i < 4; i++) await assert.rejects(p.delete('c/h/5', undefined), { code: 'DELETE_NOT_AUTHORIZED' }); assert.equal(p.stats().reason, 'repeated_unauthorized');
  clock.advance(3_600_001); p.requestUnfreeze('a'); p.approveUnfreeze('b'); for (let i = 0; i < 3; i++) await assert.rejects(p.put('c/h/6', B('zz'), { overwrite: true }), { code: 'IMMUTABLE_OVERWRITE_REFUSED' }); assert.equal(p.stats().reason, 'mass_overwrite');
  assert.ok(audit.verify().ok); assert.ok(audit.entries.some((e) => e.action === 'freeze') && audit.entries.some((e) => e.action === 'unfreeze'));
});
test('the replicator keeps working through a ProtectedProvider(versioned) and heals bit-rot via copy-forward overwrite; with overwrite refused it surfaces the conflict loudly', async () => {
  const w = mkWorld(), clock = w.clock, prot = new ProtectedProvider(w.primary, { clock, overwrite: 'versioned' }); const s = await w.open('dev-A', 'ses-1', { remotes: { primary: prot, secondary: w.secondary } }); await w.fill(s, 4);
  const t = rawApp(w); await t.request({ method: 'PUT', path: `/nexa-pres/${chunkKey(s.handle, 2)}`, body: B('rot') });
  const sc = await s.replicator.scrub(); assert.deepEqual(sc.damaged, [{ r: 'primary', seq: 2 }]); await s.replicator.drain();
  assert.equal(sha256(await w.primary.get(chunkKey(s.handle, 2))), s.replicator.chunks.get(2).digest, 'healed'); assert.equal((await w.primary.listVersions(chunkKey(s.handle, 2))).length, 3, 'rot version kept as evidence');
  const strict = mkWorld({ seed: 'strict' }), pr = new ProtectedProvider(strict.primary, { clock: strict.clock }), s2 = await strict.open('dev-A', 'ses-2', { remotes: { primary: pr, secondary: strict.secondary } }); await strict.fill(s2, 2);
  await rawApp(strict).request({ method: 'PUT', path: `/nexa-pres/${chunkKey(s2.handle, 0)}`, body: B('rot') }); await s2.replicator.scrub(); const dr = await s2.replicator.drain({ maxMs: 120_000 }); assert.equal(dr.done, false); assert.ok(s2.replicator.counters.retries > 0, 'the refused heal is retried/backed off, never forced');
  assert.equal(sha256(await strict.primary.get(chunkKey(s2.handle, 0))), sha256(B('rot')), 'default policy never overwrites; repair is an explicit restore-from-versions action');
});
test('RETENTION extended: per-session policy, optional authorizer role list, legal hold, and hard purge of versions only after retention/lock/MFA all allow', async () => {
  const w = createVendorWorld({ s3Principal: 'ops', s3Cfg: { retention: { mode: 'COMPLIANCE', days: 30 } }, s3FakeOpts: { mfaDelete: true } }), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 3);
  const audit = new AuditLog({ salt: 'ret-audit-0123456789012', clock: w.clock }), rm = new RetentionManager({ clock: w.clock, audit, providers: { primary: w.primary, secondary: w.secondary }, policy: { retainDays: 365, graceDays: 10, authorizers: ['dpo', 'cfo'] } });
  rm.registerSession(s.handle, w.clock.now(), { retainDays: 40, graceDays: 2 }); assert.equal(rm.retentionEndsAt(s.handle), w.clock.now() + 40 * DAY);
  assert.throws(() => rm.requestDeletion(s.handle, { requester: 'doc' }), { code: 'RETENTION_ACTIVE' }); w.clock.advance(41 * DAY);
  rm.setLegalHold(s.handle, true, 'legal'); assert.throws(() => rm.requestDeletion(s.handle, { requester: 'doc' }), { code: 'LEGAL_HOLD' }); rm.setLegalHold(s.handle, false, 'legal');
  const t = rm.requestDeletion(s.handle, { requester: 'doc' }); w.clock.advance(3 * DAY);
  assert.throws(() => rm.authorizeDeletion(t.id, { authorizer: 'doc' }), { code: 'SECOND_AUTHORIZATION_REQUIRED' }); assert.throws(() => rm.authorizeDeletion(t.id, { authorizer: 'intern' }), { code: 'NOT_AN_AUTHORIZER_ROLE' });
  rm.authorizeDeletion(t.id, { authorizer: 'dpo' });
  await assert.rejects(rm.execute(t.id, { who: 'dpo', purge: { mfa: () => `${w.s3.fake.mfaSerial} 000000` } }), { code: 'FORBIDDEN', message: /MFA/ });
  const r = await rm.execute(t.id, { who: 'dpo', purge: { mfa: () => `${w.s3.fake.mfaSerial} ${w.s3.fake.mfaNow()}` } }); assert.ok(r.deleted > 0); assert.equal(w.s3.fake.rawKeys().length, 0, 'all versions gone from the primary after lock expiry + MFA + guard');
  assert.ok(audit.verify().ok);
});
