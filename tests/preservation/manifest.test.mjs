import test from 'node:test';
import assert from 'node:assert/strict';
import { ManifestSigner, makeRecord, verifyManifest, detectFork, GENESIS, initBody, NO_RIGHTS, fingerprintOf, readManifest, manifestKey, encodeRecord, discoverHandles } from '../../preservation/manifest.mjs';
import { MemoryProvider } from '../../preservation/providers.mjs';

const H = 'h'.repeat(8), dg = (n) => String(n).padStart(64, 'a');
function build(signer, { chunks = 5, seal = true, handle = H, body } = {}) {
  const recs = []; const push = (type, b) => { const prev = recs.length ? recs[recs.length - 1].hash : GENESIS; recs.push(makeRecord(signer, { handle, index: recs.length, prev, type, body: b, ts: 1000 + recs.length })); };
  push('init', body ?? initBody({ pub: signer.pub, keyring: [{ recipient_id: 'a' }], ctx_enc: 'x' }));
  for (let i = 0; i < chunks; i++) push('chunk', { seq: i, digest: dg(i), size: 10 });
  if (seal) push('seal', { expected_chunks: chunks });
  return recs;
}
const codes = (v) => v.errors.map((e) => e.code);
const clone = (x) => structuredClone(x);

test('valid manifest verifies; exposes chunks, seal, head', () => {
  const s = new ManifestSigner(), recs = build(s), v = verifyManifest(recs, { handle: H, pinnedFingerprint: s.fingerprint });
  assert.ok(v.ok, JSON.stringify(v.errors)); assert.equal(v.chunks.size, 5); assert.equal(v.sealed, true); assert.equal(v.expected, 5); assert.equal(v.head.index, 6);
});
test('tampering with any field of any record is detected (hash/signature)', () => {
  const s = new ManifestSigner(), recs = build(s);
  for (let i = 0; i < recs.length; i++) for (const mut of [(r) => { r.ts += 1; }, (r) => { r.type = r.type === 'chunk' ? 'seal' : 'chunk'; }, (r) => { r.body = { ...r.body, x: 1 }; }]) {
    const t = clone(recs); mut(t[i]); const v = verifyManifest(t, { handle: H }); assert.ok(!v.ok, `rec ${i}`); assert.ok(['TAMPERED', 'MALFORMED'].includes(codes(v)[0]));
  }
  const t = clone(recs); t[2].body.digest = dg(99); t[2].hash = 'f'.repeat(64);
  assert.ok(!verifyManifest(t, { handle: H }).ok, 'recomputed-hash forgery without the key still fails');
});
test('re-signing a modified record with a different key is rejected (signature + pinned signer)', () => {
  const s = new ManifestSigner(), evil = new ManifestSigner(), recs = build(s, { seal: false });
  const t = clone(recs); t[3] = makeRecord(evil, { handle: H, index: 3, prev: t[2].hash, type: 'chunk', body: { seq: 2, digest: dg(77), size: 10 }, ts: 1 });
  assert.deepEqual(codes(verifyManifest(t, { handle: H })), ['BAD_SIGNATURE']);
  const forged = build(evil, { chunks: 5 }); // whole-chain forgery: valid by itself, caught only by pinning
  assert.ok(verifyManifest(forged, { handle: H }).ok, 'unpinned: trust-on-first-use accepts it (documented limit)');
  assert.deepEqual(codes(verifyManifest(forged, { handle: H, pinnedFingerprint: s.fingerprint })), ['SIGNER_MISMATCH']);
});
test('truncation: sealed manifest missing chunk records, missing tail, or missing seal (anchor)', () => {
  const s = new ManifestSigner(), recs = build(s), head = { index: recs.length - 1, hash: recs[recs.length - 1].hash };
  // remove a middle chunk record: chain break
  assert.ok(codes(verifyManifest([...recs.slice(0, 3), ...recs.slice(4)], { handle: H }))[0].match(/GAP|CHAIN_BROKEN|REORDERED/));
  // drop tail incl. seal: chain valid, but anchor reveals rollback
  const cut = recs.slice(0, 4); assert.ok(verifyManifest(cut, { handle: H }).ok, 'prefix alone is a valid unsealed manifest');
  assert.deepEqual(codes(verifyManifest(cut, { handle: H, anchor: head })), ['TRUNCATED_OR_ROLLED_BACK']);
  assert.equal(verifyManifest(cut, { handle: H }).sealed, false, 'and it is visibly unsealed');
  // seal claims more chunks than present
  const s2 = new ManifestSigner(), r2 = build(s2, { chunks: 3, seal: false }); r2.push(makeRecord(s2, { handle: H, index: 4, prev: r2[3].hash, type: 'seal', body: { expected_chunks: 5 }, ts: 9 }));
  assert.deepEqual(codes(verifyManifest(r2, { handle: H })), ['SEAL_COUNT_MISMATCH']);
  assert.deepEqual(codes(verifyManifest([], { handle: H })), []); assert.ok(!verifyManifest([], { handle: H }).ok, 'empty is not ok');
});
test('reordering and replay are detected', () => {
  const s = new ManifestSigner(), recs = build(s);
  const sw = clone(recs); [sw[2], sw[3]] = [sw[3], sw[2]]; assert.ok(['REORDERED', 'GAP'].includes(codes(verifyManifest(sw, { handle: H }))[0]));
  const rp = clone(recs); rp.splice(3, 0, clone(recs[2])); assert.ok(['REPLAYED_RECORD'].includes(codes(verifyManifest(rp, { handle: H }))[0]));
  const other = build(s, { handle: 'other-handle' }); assert.deepEqual(codes(verifyManifest(other, { handle: H })), ['WRONG_SESSION'], 'records replayed from another session');
  const rec2 = build(s, { seal: false }); rec2.push(makeRecord(s, { handle: H, index: 6, prev: rec2[5].hash, type: 'chunk', body: { seq: 1, digest: dg(1), size: 10 }, ts: 1 }));
  const v = verifyManifest(rec2, { handle: H }); assert.ok(v.ok); assert.equal(v.warnings[0].code, 'DUPLICATE_CHUNK_RECORD', 'same digest replay is flagged, not double-counted'); assert.equal(v.chunks.size, 5);
  const c = build(s, { seal: false }); c.push(makeRecord(s, { handle: H, index: 6, prev: c[5].hash, type: 'chunk', body: { seq: 1, digest: dg(55), size: 10 }, ts: 1 }));
  assert.deepEqual(codes(verifyManifest(c, { handle: H })), ['CHUNK_CONFLICT']);
});
test('forked histories: detectFork and anchor mismatch', () => {
  const s = new ManifestSigner(), base = build(s, { chunks: 3, seal: false });
  const a = [...base, makeRecord(s, { handle: H, index: 4, prev: base[3].hash, type: 'chunk', body: { seq: 3, digest: dg(3), size: 1 }, ts: 5 })];
  const b = [...base, makeRecord(s, { handle: H, index: 4, prev: base[3].hash, type: 'chunk', body: { seq: 3, digest: dg(4), size: 1 }, ts: 5 })];
  assert.deepEqual(detectFork(a, b), { forked: true, at: 4 }); assert.deepEqual(detectFork(a, base), { forked: false, ahead: 'a' }); assert.deepEqual(detectFork(a, clone(a)), { forked: false, ahead: null });
  assert.deepEqual(codes(verifyManifest(b, { handle: H, anchor: { index: 4, hash: a[4].hash } })), ['FORK']);
});
test('rights escalation in init is rejected: preservation grants no training/export/evaluation rights', () => {
  const s = new ManifestSigner();
  for (const r of [{ ...NO_RIGHTS, training: true }, { ...NO_RIGHTS, export: true }, { ...NO_RIGHTS, evaluation: true }, {}]) {
    const recs = build(s, { body: { ...initBody({ pub: s.pub, keyring: [], ctx_enc: 'x' }), rights: r } });
    assert.deepEqual(codes(verifyManifest(recs, { handle: H })), ['RIGHTS_ESCALATION']);
  }
  const recs = build(s, { body: { ...initBody({ pub: s.pub, keyring: [], ctx_enc: 'x' }), purpose: 'training' } });
  assert.deepEqual(codes(verifyManifest(recs, { handle: H })), ['RIGHTS_ESCALATION']);
});
test('revocation records are honoured; records after seal other than revoke are refused', () => {
  const s = new ManifestSigner(), recs = build(s, { chunks: 2 });
  recs.push(makeRecord(s, { handle: H, index: recs.length, prev: recs[recs.length - 1].hash, type: 'revoke', body: { recipient_id: 'kms-a', reason_code: 'compromised' }, ts: 7 }));
  const v = verifyManifest(recs, { handle: H }); assert.ok(v.ok); assert.ok(v.revoked.has('kms-a'));
  recs.push(makeRecord(s, { handle: H, index: recs.length, prev: recs[recs.length - 1].hash, type: 'chunk', body: { seq: 9, digest: dg(9), size: 1 }, ts: 8 }));
  assert.deepEqual(codes(verifyManifest(recs, { handle: H })), ['RECORD_AFTER_SEAL']);
});
test('init must be first; genesis prev enforced; valid prefix is exposed up to the first error', () => {
  const s = new ManifestSigner(), recs = build(s);
  assert.deepEqual(codes(verifyManifest(recs.slice(1), { handle: H })), ['GAP']);
  assert.ok(!verifyManifest(recs.slice(1), { handle: H }).ok);
  const t = clone(recs); t[4].hash = 'bad'; const v = verifyManifest(t, { handle: H }); assert.equal(v.prefix.length, 4); assert.equal(v.errors[0].index, 4);
  assert.deepEqual(codes(verifyManifest([null], { handle: H })), ['MALFORMED']);
});
test('provider round-trip: append-only objects per record; unparseable object flagged; discoverHandles', async () => {
  const s = new ManifestSigner(), recs = build(s, { chunks: 2 }), p = new MemoryProvider('p');
  for (const r of recs) await p.put(manifestKey(H, r.index), encodeRecord(r));
  assert.ok(verifyManifest(await readManifest(p, H), { handle: H }).ok); assert.deepEqual(await discoverHandles(p), [H]);
  await p.put(manifestKey(H, 1), Buffer.from('{not json'), { overwrite: true });
  assert.deepEqual(codes(verifyManifest(await readManifest(p, H), { handle: H })), ['MALFORMED']);
  assert.equal(fingerprintOf(s.pub), s.fingerprint);
});
