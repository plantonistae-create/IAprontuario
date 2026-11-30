import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, plaintextFor } from '../../preservation/sim/world.mjs';
import { recoverSession, discoverSessions } from '../../preservation/recovery.mjs';
import { chunkKey } from '../../preservation/replicator.mjs';
import { manifestKey, ManifestSigner, makeRecord, encodeRecord } from '../../preservation/manifest.mjs';
import { MemoryProvider, FaultyProvider } from '../../preservation/providers.mjs';
import { sealChunk } from '../../preservation/envelope.mjs';
import { sha256, Rng } from '../../preservation/util.mjs';

const range = (n) => Array.from({ length: n }, (_, i) => i);
async function full(seed, n = 10) { const w = await createWorld({ seed }), s = await w.openSession(1); for (const q of range(n)) await w.add(s, q); await s.session.seal(n); assert.ok((await s.replicator.drain()).done); return { w, s, n }; }
const rec = (w, s, o = {}) => recoverSession({ providers: o.providers ?? { a: w.raw.a, b: w.raw.b }, handle: s.handle, recipients: o.recipients ?? [w.ownerUnwrap()], pinnedFingerprint: o.pin === false ? null : s.signer.fingerprint });

test('new device, only providers + owner shares: full recovery with exact plaintext, ids and report', async () => {
  const { w, s, n } = await full('r1'); const { report, data, ctx } = await rec(w, s);
  assert.equal(report.complete, true); assert.deepEqual(report.verified, range(n)); assert.deepEqual(report.missing, []); assert.deepEqual(ctx, s.ids);
  for (const q of range(n)) assert.ok(data.get(q).equals(plaintextFor('r1', 1, q)));
  assert.deepEqual(await discoverSessions({ a: w.raw.a }), [s.handle]);
  const text = JSON.stringify(report); for (const id of ['own-sim', 'enc-1', 'ses-1']) assert.ok(!text.includes(id), 'report holds no plaintext identifiers'); assert.match(report.rights, /assistential/);
});
test('one provider down: recovery succeeds from the other and says so', async () => {
  const { w, s, n } = await full('r2'); const down = new FaultyProvider(w.raw.a, { clock: w.clock, rng: new Rng('x') }); down.setDown(true);
  const { report } = await rec(w, s, { providers: { a: down, b: w.raw.b } }); assert.equal(report.complete, true); assert.equal(report.providers.a.reachable, false); assert.ok(report.chunks.every((c) => c.copies.a === 'unreachable' && c.copies.b === 'ok'));
  down.setDown(false); const both = new FaultyProvider(w.raw.b, { clock: w.clock, rng: new Rng('y') }); both.setDown(true);
  assert.equal((await rec(w, s, { providers: { a: w.raw.a, b: both } })).report.verified.length, n);
  both.setDown(false); const d1 = new FaultyProvider(w.raw.a, { clock: w.clock, rng: new Rng('z') }), d2 = new FaultyProvider(w.raw.b, { clock: w.clock, rng: new Rng('z2') }); d1.setDown(true); d2.setDown(true);
  const none = await rec(w, s, { providers: { a: d1, b: d2 } }); assert.equal(none.report.manifest.status, 'NO_VALID_MANIFEST'); assert.equal(none.data.size, 0);
});
test('one provider corrupt: bad copies are named, never used, and recovery still completes', async () => {
  const { w, s, n } = await full('r3');
  for (const q of [2, 7]) { const b = Buffer.from(await w.raw.a.get(chunkKey(s.handle, q))); b[30] ^= 4; await w.raw.a.put(chunkKey(s.handle, q), b, { overwrite: true }); }
  const { report, data } = await rec(w, s); assert.equal(report.complete, true); assert.equal(report.chunks[2].copies.a, 'corrupt'); assert.equal(report.chunks[7].copies.a, 'corrupt'); assert.equal(report.chunks[3].copies.a, 'ok');
  assert.ok(data.get(2).equals(plaintextFor('r3', 1, 2))); assert.equal(data.size, n);
  const only = await rec(w, s, { providers: { a: w.raw.a } }); assert.deepEqual(only.report.corrupt, [2, 7]); assert.equal(only.report.complete, false); assert.deepEqual(only.report.verified, [0, 1, 3, 4, 5, 6, 8, 9]);
});
test('missing chunks are reported precisely (seq list), distinguishing missing vs corrupt', async () => {
  const { w, s } = await full('r4');
  for (const p of [w.raw.a, w.raw.b]) for (const q of [1, 4]) await p.delete(chunkKey(s.handle, q), (await import('../../preservation/providers.mjs')).issueDeleteGuard({ t: 1 }));
  const b = Buffer.from(await w.raw.a.get(chunkKey(s.handle, 6))); b[40] ^= 1; await w.raw.a.put(chunkKey(s.handle, 6), b, { overwrite: true }); await w.raw.b.delete(chunkKey(s.handle, 6), (await import('../../preservation/providers.mjs')).issueDeleteGuard({ t: 2 }));
  const { report } = await rec(w, s); assert.deepEqual(report.missing, [1, 4]); assert.deepEqual(report.corrupt, [6]); assert.deepEqual(report.verified, [0, 2, 3, 5, 7, 8, 9]); assert.equal(report.complete, false);
  assert.equal(report.chunks[1].status, 'missing'); assert.equal(report.chunks[6].status, 'corrupt');
});
test('profile loss: no local vault, no journal, no signer, no ids; provider listing + owner shares + out-of-band pin is enough', async () => {
  const { w, s } = await full('r5'); w.raw.local._raw.clear(); const h = (await discoverSessions({ a: w.raw.a, b: w.raw.b }))[0];
  const { report, ctx } = await recoverSession({ providers: { a: w.raw.a, b: w.raw.b }, handle: h, recipients: [w.ownerUnwrap([w.owner.shares[1], w.owner.shares[2]])], pinnedFingerprint: s.signer.fingerprint });
  assert.equal(report.complete, true); assert.equal(ctx.encounter, 'enc-1');
});
test('key custodian unavailable & no shares: data presence is still verified by digest, nothing is decrypted', async () => {
  const { w, s } = await full('r6'); w.kmsA.available = false; w.kmsB.available = false;
  const { report, data } = await rec(w, s, { recipients: [w.kmsA, w.kmsB] }); assert.equal(report.key.status, 'UNRECOVERABLE'); assert.equal(data.size, 0); assert.equal(report.complete, false); assert.equal(report.key.reasons['kms-a'], 'CUSTODIAN_UNAVAILABLE');
});
test('revoked recipient is not used even if it still works', async () => {
  const { w, s } = await full('r7'); await s.session.replicator.revoke('kms-a', 'compromised'); await s.session.replicator.revoke('kms-b', 'compromised'); await s.replicator.drain();
  const { report } = await rec(w, s, { recipients: [w.kmsA, w.kmsB] }); assert.equal(report.key.status, 'UNRECOVERABLE'); assert.equal(report.key.reasons['kms-a'], 'REVOKED');
  assert.equal((await rec(w, s)).report.complete, true, 'owner recovery recipient still works');
});
test('forked histories across providers: recovery refuses instead of picking a side', async () => {
  const { w, s } = await full('r8'); const e = new ManifestSigner();
  // attacker (or split-brain device) writes a different record 5 to provider B using the same chain prefix
  const prev = JSON.parse((await w.raw.b.get(manifestKey(s.handle, 4))).toString()), forged = makeRecord(s.signer, { handle: s.handle, index: 5, prev: prev.hash, type: 'chunk', body: { seq: 4, digest: '0'.repeat(64), size: 1 }, ts: 1 });
  await w.raw.b.put(manifestKey(s.handle, 5), encodeRecord(forged), { overwrite: true });
  const { report, data } = await rec(w, s); assert.equal(report.manifest.status, 'FORKED'); assert.equal(report.manifest.at, 5); assert.equal(data.size, 0); void e;
});
test('manifest truncated on one provider: other provider wins; truncated on both: unmanifested chunks are still authenticated and recovered, flagged', async () => {
  const { w, s, n } = await full('r9'), P = (await import('../../preservation/providers.mjs')).issueDeleteGuard;
  for (let i = n + 1; i >= 6; i--) await w.raw.a.delete(manifestKey(s.handle, i), P({ t: 1 }));
  const one = await rec(w, s); assert.equal(one.report.complete, true); assert.ok(one.report.providers.a.behind_by > 0);
  const anchored = await recoverSession({ providers: { a: w.raw.a }, handle: s.handle, recipients: [w.ownerUnwrap()], pinnedFingerprint: s.signer.fingerprint, anchor: { index: n + 1, hash: 'x'.repeat(64) } });
  assert.equal(anchored.report.manifest.status, 'PARTIAL'); assert.equal(anchored.report.manifest.errors[0].code, 'TRUNCATED_OR_ROLLED_BACK');
  for (let i = n + 1; i >= 6; i--) await w.raw.b.delete(manifestKey(s.handle, i), P({ t: 2 }));
  const both = await rec(w, s); assert.equal(both.report.sealed, false); assert.equal(both.report.complete, false); assert.deepEqual(both.report.recovered_unmanifested, [5, 6, 7, 8, 9]); assert.ok(both.report.verified.includes(0));
  for (const q of both.report.recovered_unmanifested) assert.ok(both.data.get(q).equals(plaintextFor('r9', 1, q)));
});
test('whole-chain forgery by a provider-side attacker is caught only with the out-of-band pin (unpinned run warns)', async () => {
  const { w, s } = await full('r10'); const evil = new ManifestSigner(), fake = new MemoryProvider('evil');
  const init = JSON.parse((await w.raw.a.get(manifestKey(s.handle, 0))).toString()); const forgedInit = makeRecord(evil, { handle: s.handle, index: 0, prev: '0'.repeat(64), type: 'init', body: { ...init.body, pub: evil.pub }, ts: 1 });
  await fake.put(manifestKey(s.handle, 0), encodeRecord(forgedInit));
  const pinned = await recoverSession({ providers: { evil: fake }, handle: s.handle, recipients: [w.ownerUnwrap()], pinnedFingerprint: s.signer.fingerprint }); assert.equal(pinned.report.manifest.status, 'NO_VALID_MANIFEST');
  const unpinned = await recoverSession({ providers: { evil: fake }, handle: s.handle, recipients: [w.ownerUnwrap()] }); assert.ok(unpinned.report.warnings.some((x) => /SIGNER_NOT_PINNED/.test(x)));
});
test('chunk replaced by another session\'s valid ciphertext (right digest forged in manifest impossible) is flagged', async () => {
  const { w, s } = await full('r11'); const other = new MemoryProvider('o'); for (const k of await w.raw.a.list('')) await other.put(k, await w.raw.a.get(k));
  const fake = sealChunk(Buffer.alloc(32, 7), { owner: 'x', encounter: 'y', session: 'z' }, 3, Buffer.from('foreign')); await other.put(chunkKey(s.handle, 3), fake, { overwrite: true });
  const { report } = await recoverSession({ providers: { o: other }, handle: s.handle, recipients: [w.ownerUnwrap()], pinnedFingerprint: s.signer.fingerprint }); assert.deepEqual(report.corrupt, [3]); assert.equal(sha256(fake) === s.replicator.chunks.get(3).digest, false);
});
