import test from 'node:test';
import assert from 'node:assert/strict';
import { createVendorWorld } from './fakes/vendor-world.mjs';
import { recoverWithCustody } from '../../preservation/custody/service.mjs';
import { discoverSessions } from '../../preservation/recovery.mjs';
import { newSessionId } from '../../preservation/session.mjs';
import { ProtectedProvider, AnchorWitness } from '../../preservation/protection/guarded.mjs';
import { AuditedProvider } from '../../preservation/protection/audited.mjs';
import { AuditLog } from '../../preservation/audit.mjs';
import { MemoryProvider } from '../../preservation/providers.mjs';
import { Rng, sha256 } from '../../preservation/util.mjs';

const providersOf = (w) => ({ primary: w.primary, secondary: w.secondary });

test('two devices of ONE owner record different sessions at the same time against the same two providers: no collision, nothing overwritten, both fully redundant', async () => {
  const w = createVendorWorld({ seed: 'md' }), idA = newSessionId('dev-A', (n) => new Rng('ia').bytes(n)), idB = newSessionId('dev-B', (n) => new Rng('ib').bytes(n));
  const A = await w.open('dev-A', idA, { local: new MemoryProvider('vaultA') }), B = await w.open('dev-B', idB, { local: new MemoryProvider('vaultB') });
  assert.notEqual(A.handle, B.handle);
  for (let i = 0; i < 12; i++) { await Promise.all([w.add(A, i), w.add(B, i, 80)]); if (i % 3 === 0) await Promise.all([A.replicator.step(), B.replicator.step()]); }
  await Promise.all([A.session.seal(12), B.session.seal(12)]); await Promise.all([A.replicator.drain(), B.replicator.drain()]);
  for (const s of [A, B]) assert.equal(s.replicator.summary().redundant, 12);
  const keys = w.s3.fake.rawKeys(); assert.equal(keys.filter((k) => k.startsWith('c/')).length, 24); assert.ok(keys.every((k) => w.s3.fake.rawVersions(k).length === 1), 'no object ever overwritten');
  assert.deepEqual(await discoverSessions(providersOf(w)), [A.handle, B.handle].sort());
});
test('DEVICE LOSS: device A (vault, journal, signer, DEK, all local state) is gone; a fresh device reconstructs A and B from providers + owner shares ONLY', async () => {
  const w = createVendorWorld({ seed: 'dl' }), A = await w.open('dev-A', newSessionId('dev-A', (n) => new Rng('x').bytes(n)), { local: new MemoryProvider('vA') }), B = await w.open('dev-B', newSessionId('dev-B', (n) => new Rng('y').bytes(n)), { local: new MemoryProvider('vB') });
  await w.fill(A, 9); await w.fill(B, 5); const expected = new Map([[A.handle, A.plain], [B.handle, B.plain]]);
  // nothing from the old devices is used below: fresh objects built from the providers and the paper shares
  const handles = await discoverSessions(providersOf(w)); assert.equal(handles.length, 2); const owner = w.ownerUnwrap(3);
  for (const h of handles) { const r = await recoverWithCustody({ providers: providersOf(w), handle: h, custodians: [], owner, principal: 'dev-C' }); assert.equal(r.report.complete, true); assert.equal(r.report.key.recipient, 'owner-recovery'); for (const [seq, pt] of expected.get(h)) assert.ok(r.data.get(seq).equals(pt)); assert.equal(r.report.warnings.length > 0, true, 'unpinned signer is flagged'); }
  // a new device that IS allowed by the custodians recovers without the paper shares
  const viaCust = await recoverWithCustody({ providers: providersOf(w), handle: A.handle, custodians: w.custodianList(), principal: 'dev-B' }); assert.equal(viaCust.report.complete, true); assert.notEqual(viaCust.report.key.recipient, 'owner-recovery');
  // a device nobody authorised cannot use the custodians and, without shares, gets nothing
  const stranger = await recoverWithCustody({ providers: providersOf(w), handle: A.handle, custodians: w.custodianList(), principal: 'dev-evil' }); assert.equal(stranger.report.complete, false); assert.equal(stranger.data.size, 0);
  // too few shares: refused
  assert.throws(() => w.ownerUnwrap(2), { code: 'SHAMIR_INSUFFICIENT' });
});
test('mid-session device loss: chunks confirmed on the providers survive, the unconfirmed tail is reported lost precisely (never silently)', async () => {
  const w = createVendorWorld({ seed: 'ml' }), A = await w.open('dev-A', 'ses-ml', { local: new MemoryProvider('vA') });
  for (let i = 0; i < 10; i++) await w.add(A, i); for (let g = 0; g < 3; g++) await A.replicator.step(); // all replicated
  for (let i = 10; i < 13; i++) await w.add(A, i); // 3 more chunks only in the local vault, then the device is destroyed before they upload
  const r = await recoverWithCustody({ providers: providersOf(w), handle: A.handle, custodians: [], owner: w.ownerUnwrap(), principal: 'dev-C' });
  assert.deepEqual(r.report.verified, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); assert.equal(r.report.complete, false, 'not sealed: not claimed complete');
});
test('SAME session id on two devices (misconfiguration or attack): ProtectedProvider refuses to overwrite device A\'s manifest/chunks; A stays intact and recoverable', async () => {
  const w = createVendorWorld({ seed: 'dup' }), A = await w.open('dev-A', 'ses-same', { local: new MemoryProvider('vA') }); await w.fill(A, 4);
  const prot = { primary: new ProtectedProvider(w.primary, { clock: w.clock }), secondary: new ProtectedProvider(w.secondary, { clock: w.clock }) };
  const B = await w.open('dev-B', 'ses-same', { local: new MemoryProvider('vB'), remotes: prot }); assert.equal(B.handle, A.handle, 'ids collide by construction in this test');
  await w.add(B, 0); await assert.rejects(B.replicator.step(), { code: 'IMMUTABLE_OVERWRITE_REFUSED' });
  const r = await recoverWithCustody({ providers: providersOf(w), handle: A.handle, custodians: [], owner: w.ownerUnwrap(), principal: 'dev-C' }); assert.equal(r.report.complete, true); for (const [seq, pt] of A.plain) assert.ok(r.data.get(seq).equals(pt));
  for (const k of w.s3.fake.rawKeys()) assert.equal(w.s3.fake.rawVersions(k).length, 1, `${k} untouched`);
});
test('newSessionId: device-scoped, 64 random bits, validated, no collisions in 20k draws', () => {
  const seen = new Set(); for (let i = 0; i < 20000; i++) seen.add(newSessionId(i % 2 ? 'dev-A' : 'dev-B')); assert.equal(seen.size, 20000);
  assert.throws(() => newSessionId('bad id|x'), { code: 'BAD_ID' }); assert.match(newSessionId('dev-A'), /^dev-A-[0-9a-f]{16}$/);
});

test('ACCESS AUDIT: every storage op is logged hash-chained with SALTED ids and no object bytes/keys/handles/device names in clear; salt changes every identifier hash', async () => {
  const w = createVendorWorld({ seed: 'au' }), clock = w.clock, salt1 = 'audit-salt-one-0123456789', audit = new AuditLog({ salt: salt1, clock, forbid: ['own-vw', 'dev-A'] });
  const A = await w.open('dev-A', 'ses-au', { remotes: { primary: new AuditedProvider(w.primary, { audit, actor: 'dev-A' }), secondary: new AuditedProvider(w.secondary, { audit, actor: 'dev-A' }) } }); await w.fill(A, 3);
  const ser = JSON.stringify(audit.entries); assert.ok(audit.entries.length > 20 && audit.verify().ok); for (const bad of [A.handle, 'ses-au', 'own-vw', 'dev-A', 'c/', 'm/']) assert.ok(!ser.includes(bad), bad);
  assert.ok(audit.entries.every((e) => e.actor_h.length === 32 && (e.target_h === null || e.target_h.length === 32)));
  const other = new AuditLog({ salt: 'a-different-salt-0123456789', clock }); assert.notEqual(other.hashId('actor', 'dev-A'), audit.entries[0].actor_h); assert.equal(audit.hashId('actor', 'dev-A'), audit.entries[0].actor_h, 'stable within a salt: lets the owner correlate');
  const prot = new AuditedProvider(w.primary, { audit, actor: 'intruder' }); await assert.rejects(prot.delete('c/x/1', undefined), { code: 'DELETE_NOT_AUTHORIZED' }); assert.equal(audit.entries.at(-1).outcome, 'refused'); assert.equal(audit.entries.at(-1).action, 'storage_refused');
});
test('ACCESS AUDIT tail truncation / replacement is invisible to the chain alone but caught by the witness anchor', async () => {
  const w = createVendorWorld({ seed: 'at' }), audit = new AuditLog({ salt: 'audit-salt-two-0123456789', clock: w.clock }), witness = new AnchorWitness({ clock: w.clock });
  for (let i = 0; i < 12; i++) audit.append({ actor: 'u', action: 'scrub', meta: { count: i } }); const h = audit.head(); witness.publish({ handle: 'audit-log', index: h.index, hash: h.hash }); const anchor = witness.anchorFor('audit-log');
  for (let i = 0; i < 4; i++) audit.append({ actor: 'u', action: 'scrub', meta: { count: 100 + i } }); assert.equal(AuditLog.verifyAnchored(audit.entries, anchor).anchored, true);
  const truncated = audit.entries.slice(0, 8); assert.equal(AuditLog.verify(truncated).ok, true, 'chain alone is satisfied'); assert.equal(AuditLog.verifyAnchored(truncated, anchor).code, 'TRUNCATED_BEFORE_ANCHOR');
  const rebuilt = new AuditLog({ salt: 'audit-salt-two-0123456789', clock: w.clock }); for (let i = 0; i < 12; i++) rebuilt.append({ actor: 'u', action: 'scrub', meta: { count: i === 3 ? 999 : i } }); assert.equal(AuditLog.verify(rebuilt.entries).ok, true); assert.equal(AuditLog.verifyAnchored(rebuilt.entries, anchor).code, 'REPLACED_BEFORE_ANCHOR');
});
test('shared-fake sanity: both providers hold only opaque, high-entropy bytes (no plaintext, no owner/device ids in any key or manifest)', async () => {
  const w = createVendorWorld({ seed: 'op' }), A = await w.open('dev-A', 'ses-op'); await w.fill(A, 4);
  const keys = [...w.s3.fake.rawKeys(), ...w.st.fake.rawKeys()].join('\n'); for (const bad of ['own-vw', 'dev-A', 'ses-op', 'enc-']) assert.ok(!keys.includes(bad), bad);
  const blob = Buffer.concat([...w.s3.fake.rawBytes(), ...w.st.fake.rawBytes()]).toString('latin1'); for (const bad of ['own-vw', 'ses-op', 'enc-ses-op']) assert.ok(!blob.includes(bad), `${bad} leaked in stored bytes`); void sha256;
});
