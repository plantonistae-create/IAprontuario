import test from 'node:test';
import assert from 'node:assert/strict';
import { createVendorWorld } from './fakes/vendor-world.mjs';
import { FakeCustodian, wrapForCustodian, unwrapFromCustodian, assertCustodian } from '../../preservation/custody/custodian.mjs';
import { createOwnerVss, ownerRecipientFromVss, buildKeyringCustody, unwrapKeyringCustody, rotateKeys, revokeRecipient, recoverWithCustody, cryptoReadback, reencryptSession } from '../../preservation/custody/service.mjs';
import { readManifest, verifyManifest } from '../../preservation/manifest.mjs';
import { newSessionKey, openChunk, sealChunk } from '../../preservation/envelope.mjs';
import { Replicator, chunkKey } from '../../preservation/replicator.mjs';
import { ManifestSigner } from '../../preservation/manifest.mjs';
import { MemoryProvider } from '../../preservation/providers.mjs';
import { AuditLog } from '../../preservation/audit.mjs';
import { sha256, Rng } from '../../preservation/util.mjs';

const providersOf = (w) => ({ primary: w.primary, secondary: w.secondary });

test('SEGREGATION: custodian sees only handles/principals/ephemeral keys; no chunk, no DEK, no plaintext; it refuses bulk input', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 5);
  const { report } = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(report.complete, true);
  for (const c of w.custodianList()) {
    const seen = JSON.stringify(c.observed); assert.ok(c.observed.length > 0 || c !== w.custodians.a);
    for (const obj of [...w.s3.fake.rawBytes(), ...w.st.fake.rawBytes()]) assert.ok(!seen.includes(obj.toString('base64').slice(0, 24)));
    for (const pt of s.plain.values()) assert.ok(!seen.includes(pt.toString('base64')) && !seen.includes(pt.toString('hex')));
    assert.ok(!seen.includes(s.dek.toString('hex')) && !seen.includes(s.dek.toString('base64')), 'custodian never saw the DEK');
    assert.throws(() => c.deriveSharedSecret({ version: 1, ephemeralPub: Buffer.alloc(2000).toString('base64'), handle: s.handle, principal: 'dev-A' }), { code: 'CUSTODIAN_BAD_INPUT' });
  }
  for (const m of ['publicKeys', 'deriveSharedSecret', 'rotate', 'revokeHandle', 'revokePrincipal', 'disableVersion', 'destroyVersion', 'destroyAll']) assert.equal(typeof w.custodians.a[m], 'function', m);
  for (const m of ['wrap', 'unwrap', 'get', 'put', 'decrypt']) assert.ok(!(m in w.custodians.a) || m === 'wrap' && false, `custodian must not expose ${m}`);
  assert.ok(assertCustodian(w.custodians.a));
});
test('SEGREGATION: storage holds only ciphertext + wrapped keys; with everything storage has (no custodian, no shares) nothing decrypts', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 4);
  const v = verifyManifest(await readManifest(w.primary, s.handle), { handle: s.handle }), chunk = await w.primary.get(chunkKey(s.handle, 0));
  for (let i = 0; i < 50; i++) assert.throws(() => openChunk(new Rng(`g${i}`).bytes(32), s.ids, 0, chunk), { code: 'AUTH_FAILED' });
  const all = Buffer.concat([...w.s3.fake.rawBytes(), ...w.st.fake.rawBytes()]).toString('latin1'); for (const pt of s.plain.values()) assert.ok(!all.includes(pt.toString('latin1')));
  const mk = JSON.stringify(v.init); assert.ok(!mk.includes(s.dek.toString('base64')) && !mk.includes('own-vw'), 'manifest holds neither DEK nor raw owner id');
  // and the custodian public keys alone are useless
  const wrong = new FakeCustodian({ id: 'cust-a', provider: 'vendor-a' }); assert.throws(() => unwrapKeyringCustody({ keyrings: [v.keyrings[0]], handle: s.handle, custodians: [wrong], principal: 'dev-A' }), { code: 'KEY_UNRECOVERABLE' });
});
test('custodian access control: unlisted device refused; revoked principal refused; audit never contains handles in clear', async () => {
  const clock = { now: () => 1_800_000_000_000 }, audit = new AuditLog({ salt: 'audit-salt-0123456789', clock }), c = new FakeCustodian({ id: 'cust-x', provider: 'v', allow: ['dev-A'], audit }), dek = newSessionKey();
  const e = wrapForCustodian(c, dek, 'h1'); assert.throws(() => unwrapFromCustodian(c, e, 'h1', 'dev-Z'), { code: 'CUSTODIAN_FORBIDDEN' });
  assert.ok(unwrapFromCustodian(c, e, 'h1', 'dev-A').equals(dek)); c.revokePrincipal('dev-A'); assert.throws(() => unwrapFromCustodian(c, e, 'h1', 'dev-A'), { code: 'CUSTODIAN_REVOKED' });
  assert.ok(audit.verify().ok); assert.ok(!JSON.stringify(audit.entries).includes('h1"') && !JSON.stringify(audit.entries).includes('dev-A'));
  // wrap bound to handle: unwrapping under another handle fails
  const c2 = new FakeCustodian({ id: 'cust-y', provider: 'v' }), e2 = wrapForCustodian(c2, dek, 'h1'); assert.throws(() => unwrapFromCustodian(c2, e2, 'h2', 'p'), { code: 'UNWRAP_FAILED' });
});
test('keyring policy: needs >=2 independent custodian providers and the owner recipient', () => {
  const dek = newSessionKey(), a = new FakeCustodian({ id: 'a', provider: 'same' }), b = new FakeCustodian({ id: 'b', provider: 'same' }), c = new FakeCustodian({ id: 'c', provider: 'other' }), o = createOwnerVss({ k: 2, n: 3 }).publicRecipient;
  assert.throws(() => buildKeyringCustody({ dek, handle: 'h', custodians: [a, b], owner: o }), { code: 'CUSTODY_NOT_REDUNDANT' });
  assert.throws(() => buildKeyringCustody({ dek, handle: 'h', custodians: [a, c], owner: null }), { code: 'CUSTODY_NO_OWNER_RECOVERY' });
  assert.throws(() => buildKeyringCustody({ dek, handle: 'h', custodians: [a, a, c], owner: o }), { code: 'DUPLICATE_RECIPIENT' });
  assert.equal(buildKeyringCustody({ dek, handle: 'h', custodians: [a, b, c], owner: o }).length, 4);
});

test('ROTATION: custodian key rotation re-wraps the DEK WITHOUT touching a single ciphertext byte; old key versions can then be destroyed', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 6);
  const before = { a: w.s3.fake.rawKeys().filter((k) => k.startsWith('c/')).map((k) => sha256(w.s3.fake.rawVersions(k)[0].bytes)), puts: w.s3.fake.log.filter((l) => l.method === 'PUT').length };
  await rotateKeys({ replicator: s.replicator, handle: s.handle, dek: s.dek, custodians: w.custodianList(), owner: w.owner.publicRecipient }); await s.replicator.drain();
  const after = w.s3.fake.rawKeys().filter((k) => k.startsWith('c/')).map((k) => sha256(w.s3.fake.rawVersions(k)[0].bytes)); assert.deepEqual(after, before.a, 'chunk objects byte-identical');
  assert.equal(w.s3.fake.rawKeys().filter((k) => k.startsWith('c/')).every((k) => w.s3.fake.rawVersions(k).length === 1), true, 'no new data versions');
  const v = verifyManifest(await readManifest(w.secondary, s.handle), { handle: s.handle }); assert.equal(v.ok, true); assert.equal(v.keyrings.length, 2); assert.ok(v.keyrings[1].every((e) => e.kind !== 'custodian-ecies' || e.key_version === 2));
  // old key versions destroyed => only the new wraps work; recovery still complete
  for (const c of w.custodianList()) c.destroyVersion(1);
  const r = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-B' }); assert.equal(r.report.complete, true); assert.equal(r.report.key.status, 'OK');
  for (const [seq, pt] of s.plain) assert.ok(r.data.get(seq).equals(pt));
});
test('ROTATION: without the rewrap, destroying old versions makes the custodians useless (proves the rewrap record is what matters); owner shares still recover', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 3);
  for (const c of w.custodianList()) { c.rotate(); c.destroyVersion(1); }
  const noOwner = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(noOwner.report.key.status, 'UNRECOVERABLE'); assert.equal(noOwner.report.complete, false);
  const viaOwner = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: [], owner: w.ownerUnwrap(), principal: 'dev-A' }); assert.equal(viaOwner.report.complete, true);
});
test('REVOCATION: stops FUTURE unwraps through the revoked custodian and recovery skips it; a DEK already obtained stays valid (documented limit)', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 3);
  const stolen = unwrapFromCustodian(w.custodians.a, (await readManifest(w.primary, s.handle))[0].body.keyring.find((e) => e.recipient_id === 'cust-a'), s.handle, 'dev-A'); // attacker/insider got the DEK before revocation
  await revokeRecipient({ replicator: s.replicator, custodian: w.custodians.a, handle: s.handle }); await s.replicator.drain();
  const entryA = (await readManifest(w.primary, s.handle))[0].body.keyring.find((e) => e.recipient_id === 'cust-a'); assert.throws(() => unwrapFromCustodian(w.custodians.a, entryA, s.handle, 'dev-A'), { code: 'CUSTODIAN_REVOKED' });
  const v = verifyManifest(await readManifest(w.primary, s.handle), { handle: s.handle }); assert.ok(v.revoked.has('cust-a'));
  const r = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.equal(r.report.complete, true); assert.notEqual(r.report.key.recipient, 'cust-a');
  const onlyRevoked = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: [w.custodians.a], principal: 'dev-A' }); assert.equal(onlyRevoked.report.key.status, 'UNRECOVERABLE'); assert.equal(onlyRevoked.report.key.reasons['cust-a@1'], 'REVOKED');
  // LIMIT: the already-extracted DEK still decrypts every existing chunk copy, forever. Revocation is not recall.
  const obj = await w.primary.get(chunkKey(s.handle, 0)); assert.ok(openChunk(stolen, s.ids, 0, obj).equals(s.plain.get(0)));
});

test('FULL RE-ENCRYPTION: new DEK + new session generation; old DEK cannot open new objects; old generation untouched until retention deletes it', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 5);
  const rec = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' });
  const g2 = await reencryptSession({ recovered: rec, oldIds: s.ids, newSessionId: 'ses-1-g2', handleSalt: (await import('./fakes/vendor-world.mjs')).SALT, custodians: w.custodianList(), owner: w.owner.publicRecipient,
    open: async ({ handle }) => { const signer = new ManifestSigner(); return { signer, replicator: new Replicator({ handle, local: new MemoryProvider('l2'), remotes: providersOf(w), signer, clock: w.clock, rng: new Rng('g2') }) }; } });
  await g2.replicator.drain(); assert.equal(g2.chunks, 5); assert.notEqual(g2.handle, s.handle); assert.ok(!g2.dek.equals(s.dek));
  const newObj = await w.primary.get(chunkKey(g2.handle, 0)), oldObj = await w.primary.get(chunkKey(s.handle, 0));
  assert.throws(() => openChunk(s.dek, g2.ids, 0, newObj), { code: 'AUTH_FAILED' }); assert.ok(oldObj && !oldObj.equals(newObj));
  assert.throws(() => openChunk(g2.dek, s.ids, 0, oldObj), { code: 'AUTH_FAILED' });
  const r2 = await recoverWithCustody({ providers: providersOf(w), handle: g2.handle, custodians: [], owner: w.ownerUnwrap(), principal: 'dev-A' }); assert.equal(r2.report.complete, true);
  for (const [seq, pt] of s.plain) assert.ok(r2.data.get(seq).equals(pt));
  const old = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: [], owner: w.ownerUnwrap(), principal: 'dev-A' }); assert.equal(old.report.complete, true, 'old generation still intact');
  // refuses to re-encrypt from an incomplete recovery
  await assert.rejects(reencryptSession({ recovered: { report: { complete: false }, data: new Map() }, oldIds: s.ids, newSessionId: 'x', handleSalt: 'x'.repeat(20), custodians: w.custodianList(), owner: w.owner.publicRecipient, open: async () => null }), { code: 'REENCRYPT_SOURCE_INCOMPLETE' });
});

test('RECOVERY after loss of ONE custodian (each of the three in turn): the remaining two or the owner shares are enough', async () => {
  for (const lost of ['a', 'b', 'c']) {
    const w = createVendorWorld({ seed: `one-${lost}` }), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 4);
    w.custodians[lost].destroyAll(); w.custodians[lost].setAvailable(false);
    const r = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-B' }); assert.equal(r.report.complete, true, lost); assert.notEqual(r.report.key.recipient, `cust-${lost}`);
  }
});
test('RECOVERY after loss of a WHOLE provider ACCOUNT (storage + custodian of that vendor gone): rebuild from the OTHER provider + owner shares only', async () => {
  for (const lost of ['a', 'b']) {
    const w = createVendorWorld({ seed: `acct-${lost}` }), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 6);
    const survivor = lost === 'a' ? { secondary: w.secondary } : { primary: w.primary };
    // the entire vendor account is gone: its storage is unreachable and its custodian destroyed; vendor C custodian is ALSO unreachable, device A is gone, no local vault
    w.custodians[lost].destroyAll(); w.custodians[lost].setAvailable(false); w.custodians.c.setAvailable(false);
    const other = lost === 'a' ? 'b' : 'a';
    const viaOtherCustodian = await recoverWithCustody({ providers: survivor, handle: s.handle, custodians: [w.custodians[other]], principal: 'dev-B' }); assert.equal(viaOtherCustodian.report.complete, true);
    w.custodians[other].setAvailable(false); // now ONLY owner shares + the surviving storage
    const viaOwner = await recoverWithCustody({ providers: survivor, handle: s.handle, custodians: w.custodianList(), owner: w.ownerUnwrap(), principal: 'dev-B' });
    assert.equal(viaOwner.report.complete, true); assert.equal(viaOwner.report.key.recipient, 'owner-recovery'); for (const [seq, pt] of s.plain) assert.ok(viaOwner.data.get(seq).equals(pt));
    const tooFew = createVendorWorld; void tooFew; await assert.rejects(async () => ownerRecipientFromVss('owner-recovery', w.owner.shares.slice(0, 2), w.owner.commitments), { code: 'SHAMIR_INSUFFICIENT' });
  }
});
test('total custody loss = honest data loss: every custodian destroyed and owner shares lost => key UNRECOVERABLE, ciphertext still verifiable but unreadable (crypto-shredding)', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 3);
  w.custodianList().forEach((c) => c.destroyAll()); const r = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' });
  assert.equal(r.report.key.status, 'UNRECOVERABLE'); assert.equal(r.report.complete, false); assert.equal(r.data.size, 0); assert.equal(r.report.chunks.every((c) => c.status === 'present_encrypted_no_key'), true);
});

test('CRYPTOGRAPHIC READBACK: digest AND AAD-bound decrypt; catches a digest-consistent object sealed for the WRONG position that digest-only readback passes', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'), pt = (i) => new Rng(`p${i}`).bytes(48);
  await w.add(s, 0); await s.replicator.submit(1, sealChunk(s.dek, s.ids, 77, pt(1))); await w.add(s, 2); await s.replicator.seal(3); await s.replicator.drain();
  assert.equal(s.replicator.summary().redundant, 3, 'replicator (digest-only readback) is satisfied: all three chunks look redundant');
  const r = await cryptoReadback({ provider: w.secondary, handle: s.handle, dek: s.dek, ids: s.ids });
  assert.deepEqual(r.digest_mismatch, []); assert.deepEqual(r.decrypt_failed, [1]); assert.deepEqual(r.ok, [0, 2]); assert.equal(r.all_ok, false);
  const rec = await recoverWithCustody({ providers: providersOf(w), handle: s.handle, custodians: w.custodianList(), principal: 'dev-A' }); assert.deepEqual(rec.report.undecryptable, [1]); assert.equal(rec.report.complete, false);
  // wrong DEK or wrong ids also fail the readback, never silently pass
  assert.equal((await cryptoReadback({ provider: w.secondary, handle: s.handle, dek: newSessionKey(), ids: s.ids })).ok.length, 0);
  assert.equal((await cryptoReadback({ provider: w.secondary, handle: s.handle, dek: s.dek, ids: { ...s.ids, owner: 'someone-else' } })).ok.length, 0);
});
test('CRYPTOGRAPHIC READBACK: bit-flip, missing and truncated objects are each classified', async () => {
  const w = createVendorWorld(), s = await w.open('dev-A', 'ses-1'); await w.fill(s, 4);
  const k1 = chunkKey(s.handle, 1), k2 = chunkKey(s.handle, 2), k3 = chunkKey(s.handle, 3);
  const flip = Buffer.from(await w.secondary.get(k1)); flip[40] ^= 1; w.st.fake.rawSet(k1, flip); w.st.fake.rawSet(k3, flip.subarray(0, 10));
  const gone = (await import('../../preservation/providers.mjs')).issueDeleteGuard({ tombstoneId: 't' }); await w.secondary.delete(k2, gone);
  const r = await cryptoReadback({ provider: w.secondary, handle: s.handle, dek: s.dek, ids: s.ids }); assert.deepEqual(r.digest_mismatch, [1, 3]); assert.deepEqual(r.missing, [2]); assert.deepEqual(r.ok, [0]); assert.equal(r.all_ok, false);
});
