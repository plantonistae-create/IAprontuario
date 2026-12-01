import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { newSessionKey, sealChunk, openChunk, KmsLikeRecipient, createOwnerRecovery, ownerRecipientFromShares, buildKeyring, unwrapKeyring, sessionHandle, sealCtx, openCtx } from '../../preservation/envelope.mjs';
import { MemoryProvider } from '../../preservation/providers.mjs';

const ctx = { owner: 'own-1', encounter: 'enc-1', session: 'ses-1' };
const PT = Buffer.from('AUDIO-BYTES-SENTINEL-0123456789');

test('chunk round-trip; ciphertext does not contain plaintext; tamper anywhere fails', () => {
  const dek = newSessionKey(), obj = sealChunk(dek, ctx, 0, PT);
  assert.ok(openChunk(dek, ctx, 0, obj).equals(PT)); assert.ok(!obj.includes('SENTINEL'));
  for (const i of [0, 5, 13, 20, obj.length - 1]) { const t = Buffer.from(obj); t[i] ^= 1; assert.throws(() => openChunk(dek, ctx, 0, t), (e) => ['AUTH_FAILED', 'BAD_MAGIC'].includes(e.code), `byte ${i}`); }
  assert.throws(() => openChunk(dek, ctx, 0, obj.subarray(0, obj.length - 1)), { code: 'AUTH_FAILED' });
  assert.throws(() => openChunk(dek, ctx, 0, obj.subarray(0, 10)), { code: 'BAD_MAGIC' });
  assert.throws(() => openChunk(newSessionKey(), ctx, 0, obj), { code: 'AUTH_FAILED' });
});
test('AAD binds owner|encounter|session|seq: swaps across sessions/owners/encounters/seq are rejected', () => {
  const dek = newSessionKey(), obj = sealChunk(dek, ctx, 7, PT);
  for (const bad of [{ ...ctx, owner: 'own-2' }, { ...ctx, encounter: 'enc-2' }, { ...ctx, session: 'ses-2' }]) assert.throws(() => openChunk(dek, bad, 7, obj), { code: 'AUTH_FAILED' });
  assert.throws(() => openChunk(dek, ctx, 8, obj), { code: 'AUTH_FAILED' }, 'reordering by seq swap');
  assert.throws(() => sealChunk(dek, { ...ctx, owner: 'a|b' }, 0, PT), { code: 'BAD_ID' }, 'delimiter injection refused');
  assert.throws(() => sealChunk(dek, ctx, -1, PT), { code: 'BAD_SEQ' });
});
test('sealing is deterministic per (key,seq,plaintext) yet never reuses an IV for different plaintext', () => {
  const dek = newSessionKey(), a = sealChunk(dek, ctx, 1, PT), b = sealChunk(dek, ctx, 1, PT), c = sealChunk(dek, ctx, 1, Buffer.from('other'));
  assert.ok(a.equals(b)); assert.ok(!a.subarray(4, 16).equals(c.subarray(4, 16)));
  assert.ok(!a.subarray(4, 16).equals(sealChunk(dek, ctx, 2, PT).subarray(4, 16)));
});
test('handle is opaque, salted and stable; different salt or session gives a different handle', () => {
  const h = sessionHandle('salt-0123456789abcdef', ctx);
  assert.match(h, /^[0-9a-f]{64}$/); assert.ok(!h.includes('own-1'));
  assert.equal(h, sessionHandle('salt-0123456789abcdef', ctx));
  assert.notEqual(h, sessionHandle('salt-OTHER-0123456789', ctx)); assert.notEqual(h, sessionHandle('salt-0123456789abcdef', { ...ctx, session: 'ses-2' }));
});
test('keyring: independent recipients, any single one recovers the DEK', () => {
  const dek = newSessionKey(), A = new KmsLikeRecipient({ id: 'kms-a', provider: 'cloud-a' }), B = new KmsLikeRecipient({ id: 'kms-b', provider: 'cloud-b' }), O = createOwnerRecovery({ k: 2, n: 3 });
  const kr = buildKeyring(dek, 'h1', [A, B, O.publicRecipient]);
  assert.equal(kr.length, 3);
  assert.ok(unwrapKeyring(kr, 'h1', [A]).dek.equals(dek)); assert.ok(unwrapKeyring(kr, 'h1', [B]).dek.equals(dek));
  assert.ok(unwrapKeyring(kr, 'h1', [ownerRecipientFromShares('owner-recovery', [O.shares[0], O.shares[2]])]).dek.equals(dek));
  assert.throws(() => unwrapKeyring(kr, 'other-handle', [A]), { code: 'KEY_UNRECOVERABLE' }, 'wrap is bound to the session handle');
});
test('keyring refuses single-provider custody and duplicate recipients', () => {
  const dek = newSessionKey(), A = new KmsLikeRecipient({ id: 'kms-a', provider: 'cloud-a' }), A2 = new KmsLikeRecipient({ id: 'kms-a2', provider: 'cloud-a' });
  assert.throws(() => buildKeyring(dek, 'h', [A]), { code: 'CUSTODY_NOT_REDUNDANT' });
  assert.throws(() => buildKeyring(dek, 'h', [A, A2]), { code: 'CUSTODY_NOT_REDUNDANT' });
  const B = new KmsLikeRecipient({ id: 'kms-a', provider: 'cloud-b' });
  assert.throws(() => buildKeyring(dek, 'h', [A, B]), { code: 'DUPLICATE_RECIPIENT' });
});
test('custodian unavailable: falls through to the next recipient; all unavailable reports precisely why', () => {
  const dek = newSessionKey(), A = new KmsLikeRecipient({ id: 'kms-a', provider: 'x' }), B = new KmsLikeRecipient({ id: 'kms-b', provider: 'y' }), O = createOwnerRecovery({});
  const kr = buildKeyring(dek, 'h', [A, B, O.publicRecipient]); A.available = false;
  assert.equal(unwrapKeyring(kr, 'h', [A, B]).recipient_id, 'kms-b'); B.available = false;
  const e = (() => { try { unwrapKeyring(kr, 'h', [A, B]); } catch (x) { return x; } })();
  assert.equal(e.code, 'KEY_UNRECOVERABLE'); assert.equal(e.reasons['kms-a'], 'CUSTODIAN_UNAVAILABLE'); assert.equal(e.reasons['owner-recovery'], 'NOT_PRESENTED');
  assert.ok(unwrapKeyring(kr, 'h', [A, B, ownerRecipientFromShares('owner-recovery', O.shares.slice(1))]).dek.equals(dek));
});
test('revoked recipients are skipped even if they still work', () => {
  const dek = newSessionKey(), A = new KmsLikeRecipient({ id: 'kms-a', provider: 'x' }), B = new KmsLikeRecipient({ id: 'kms-b', provider: 'y' }), kr = buildKeyring(dek, 'h', [A, B]);
  assert.equal(unwrapKeyring(kr, 'h', [A, B], { revoked: new Set(['kms-a']) }).recipient_id, 'kms-b');
  assert.throws(() => unwrapKeyring(kr, 'h', [A, B], { revoked: new Set(['kms-a', 'kms-b']) }), { code: 'KEY_UNRECOVERABLE' });
});
test('owner recovery: fewer than k shares or wrong share cannot build a recipient; private key is not retained', () => {
  const O = createOwnerRecovery({ k: 3, n: 5 }), JSONs = JSON.stringify(Object.keys(O));
  assert.throws(() => ownerRecipientFromShares('owner-recovery', O.shares.slice(0, 2)), { code: 'SHAMIR_INSUFFICIENT' });
  const other = createOwnerRecovery({ k: 3, n: 5 });
  assert.throws(() => ownerRecipientFromShares('owner-recovery', [O.shares[0], O.shares[1], other.shares[2]]), (e) => ['SHAMIR_INCONSISTENT', 'SHAMIR_CHECK_FAILED'].includes(e.code));
  assert.ok(!JSONs.includes('priv'));
  const dek = newSessionKey(), kr = buildKeyring(dek, 'h', [O.publicRecipient, new KmsLikeRecipient({ id: 'k', provider: 'p' })]);
  const wrong = ownerRecipientFromShares('owner-recovery', other.shares.slice(0, 3));
  assert.throws(() => unwrapKeyring(kr, 'h', [wrong]), { code: 'KEY_UNRECOVERABLE' }, 'a valid-but-different owner key cannot unwrap');
});
test('SEGREGATION: ciphertext provider cannot decrypt; key custodian never holds ciphertext', async () => {
  const dek = newSessionKey(), A = new KmsLikeRecipient({ id: 'kms-a', provider: 'cloud-a' }), B = new KmsLikeRecipient({ id: 'kms-b', provider: 'cloud-b' });
  const handle = sessionHandle('salt-0123456789abcdef', ctx), kr = buildKeyring(dek, handle, [A, B]);
  const store = new MemoryProvider('storage'), obj = sealChunk(dek, ctx, 0, PT);
  await store.put(`c/${handle}/00000000`, obj); await store.put(`m/${handle}/00000000`, Buffer.from(JSON.stringify({ keyring: kr, ctx_enc: sealCtx(dek, handle, ctx) })));
  // what the storage provider holds: ciphertext + wrapped keys, but never the DEK in the clear, and no raw identifiers
  const everything = Buffer.concat(await Promise.all((await store.list('')).map((k) => store.get(k))));
  assert.ok(!everything.includes(dek)); assert.ok(!everything.includes(PT)); for (const id of ['own-1', 'enc-1', 'ses-1']) assert.ok(!everything.includes(id), id);
  assert.ok(!(await store.list('')).join('|').includes('own-1'));
  // wrapped keys without a custodian are useless: brute "unwrap" with a random key fails
  assert.throws(() => unwrapKeyring(kr, handle, [new KmsLikeRecipient({ id: 'kms-a', provider: 'cloud-a' })]), { code: 'KEY_UNRECOVERABLE' }, 'a look-alike custodian is not the custodian');
  // the custodian's entire view is wrapped keys (digests of nothing it can read): no chunk bytes
  for (const v of [...A.custodianView(), ...B.custodianView()]) assert.ok(!Buffer.from(v, 'base64').includes(obj.subarray(16)));
  assert.equal(A.calls.unwrap, 0);
  // ids encrypted in the manifest can be opened only with the DEK
  assert.deepEqual(openCtx(dek, handle, sealCtx(dek, handle, ctx)), ctx);
  assert.throws(() => openCtx(dek, 'wrong-handle', sealCtx(dek, handle, ctx)), { code: 'AUTH_FAILED' });
  assert.throws(() => openCtx(randomBytes(32), handle, sealCtx(dek, handle, ctx)), { code: 'AUTH_FAILED' });
});
