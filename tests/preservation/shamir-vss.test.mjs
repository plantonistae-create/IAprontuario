import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { dealVss, verifyShare, combineVss, refreshVss, reshareVss, encodeVssShare, decodeVssShare, refreshShares256, hashCommitments256, verifyHashCommitment256, modpow, P, Q, G } from '../../preservation/shamir-vss.mjs';
import { split, combineShares, encodeShare } from '../../preservation/shamir.mjs';
import { thresholdTable, probAtLeast, makeShareEnvelope, verifyShareEnvelope, runRecoveryDrill } from '../../preservation/custody/share-ceremony.mjs';
import { createOwnerVss, ownerRecipientFromVss } from '../../preservation/custody/service.mjs';
import { newSessionKey } from '../../preservation/envelope.mjs';

const subsets = (arr, k) => (k === 0 ? [[]] : arr.flatMap((x, i) => subsets(arr.slice(i + 1), k - 1).map((r) => [x, ...r])));

test('group parameters are the RFC 3526 safe prime: p = 2q+1, g=4 has order q', () => {
  assert.equal(P.toString(2).length, 2048); assert.equal(2n * Q + 1n, P); assert.equal(modpow(G, Q, P), 1n); assert.notEqual(modpow(G, 2n, P), 1n);
});
test('Feldman VSS: every share verifies; every k-subset reconstructs the same secret; <k shares do not', () => {
  const secret = randomBytes(32), d = dealVss(secret, 3, 5);
  assert.ok(d.shares.every((s) => verifyShare(s, d.commitments)));
  for (const sub of subsets(d.shares, 3)) assert.ok(combineVss(sub, 3, d.commitments).equals(secret));
  for (const sub of subsets(d.shares, 2)) assert.throws(() => combineVss(sub, 3, d.commitments), { code: 'SHAMIR_INSUFFICIENT' });
  // forcing a 2-share "combination" through the k=2 path yields a value that fails the public commitment: <k shares leak nothing checkable
  for (const sub of subsets(d.shares, 2)) assert.throws(() => combineVss(sub, 2, d.commitments), { code: 'SHAMIR_CHECK_FAILED' });
});
test('Feldman VSS: a corrupted or substituted share is DETECTED by its holder alone and named at combine time; a cheating dealer is detected', () => {
  const secret = randomBytes(32), d = dealVss(secret, 3, 5), bad = { ...d.shares[1], y: (BigInt(`0x${d.shares[1].y}`) + 1n).toString(16) };
  assert.equal(verifyShare(bad, d.commitments), false);
  assert.ok(combineVss([d.shares[0], bad, d.shares[2], d.shares[3]], 3, d.commitments).equals(secret), 'bad share excluded, quorum of good ones used');
  assert.throws(() => combineVss([d.shares[0], bad, d.shares[2]], 3, d.commitments), { code: 'SHARE_INVALID', message: /2/ });
  // cheating dealer: hands out shares from a different polynomial than the one committed to
  const other = dealVss(secret, 3, 5); assert.equal(verifyShare(other.shares[0], d.commitments), false);
  // without commitments (the old GF(256) situation) a wrong share is only caught indirectly
  const silent = combineVss([d.shares[0], bad, d.shares[2]], 3); assert.ok(!silent.equals(secret), 'WITHOUT commitments a one-unit corruption silently yields a wrong 32-byte secret (small Lagrange weights): that is why commitments are mandatory for the owner key');
});
test('share string codec is strict', () => {
  const d = dealVss(randomBytes(32), 2, 3), s = encodeVssShare(d.shares[0], 2), p = decodeVssShare(s); assert.equal(p.x, 1); assert.equal(p.k, 2);
  for (const bad of ['', 'nxv1.2.1.0.zz', 'nxs1.2.1.AAAA.deadbeef', `${s}x`, 'nxv1.2.999.0.ab', 'nxv1.1.1.0.ab', 'nxv1.2.0.0.ab']) assert.throws(() => decodeVssShare(bad), { code: 'SHARE_MALFORMED' }, bad);
});

test('PROACTIVE REFRESH: same secret, new shares verify against NEW commitments, old shares do not; mixed epochs are refused', () => {
  const secret = randomBytes(32), d = dealVss(secret, 3, 5), r = refreshVss({ shares: d.shares, commitments: d.commitments, k: 3 });
  assert.equal(r.gen, 1); assert.deepEqual(r.disqualified, []); assert.equal(r.commitments[0], d.commitments[0], 'C0 (the secret) unchanged'); assert.notDeepEqual(r.commitments.slice(1), d.commitments.slice(1));
  for (const sub of subsets(r.shares, 3)) assert.ok(combineVss(sub, 3, r.commitments).equals(secret));
  assert.ok(r.shares.every((s, i) => s.y !== d.shares[i].y), 'every share changed');
  assert.ok(d.shares.every((s) => !verifyShare(s, r.commitments)), 'old shares are now invalid');
  assert.throws(() => combineVss([d.shares[0], d.shares[1], r.shares[2]], 3), { code: 'SHARE_GENERATION_MIX' });
  // an adversary who relabels generations still cannot mix: the result fails the commitment check
  const relabelled = [{ ...d.shares[0], gen: 1 }, { ...d.shares[1], gen: 1 }, r.shares[2]]; assert.throws(() => combineVss(relabelled, 3, r.commitments), { code: 'SHARE_INVALID' });
  assert.throws(() => combineVss(relabelled, 3), { code: 'SHAMIR_CHECK_FAILED' }, 'even without commitments, mixed shares reconstruct garbage outside the secret range');
});
test('PROACTIVE REFRESH models the mobile adversary: k-1 old shares + 1 new share (same collusion size across epochs) learn nothing usable', () => {
  const secret = randomBytes(32), d = dealVss(secret, 3, 5), r = refreshVss({ shares: d.shares, commitments: d.commitments, k: 3 });
  const stolenOld = [d.shares[0], d.shares[1]], stolenNew = r.shares[2];
  assert.throws(() => combineVss([...stolenOld, stolenNew], 3, r.commitments), (e) => ['SHARE_GENERATION_MIX', 'SHARE_INVALID'].includes(e.code));
  assert.throws(() => combineVss([{ ...stolenOld[0], gen: 1 }, { ...stolenOld[1], gen: 1 }, stolenNew], 3), { code: 'SHAMIR_CHECK_FAILED' });
});
test('PROACTIVE REFRESH: byzantine dealers (non-zero constant term; bad sub-share) are disqualified and cannot shift or break the secret; invalid holder share blocks the refresh', () => {
  const secret = randomBytes(32), d = dealVss(secret, 3, 5), r = refreshVss({ shares: d.shares, commitments: d.commitments, k: 3, byzantine: { 2: 'nonzero-constant', 4: 'bad-subshare' } });
  assert.deepEqual(r.disqualified, [2, 4]); assert.ok(combineVss(r.shares.slice(0, 3), 3, r.commitments).equals(secret)); assert.ok(r.shares.every((s) => verifyShare(s, r.commitments)));
  const bad = [...d.shares]; bad[0] = { ...bad[0], y: '1' }; assert.throws(() => refreshVss({ shares: bad, commitments: d.commitments, k: 3 }), { code: 'SHARE_INVALID' });
  let cur = d; for (let i = 0; i < 4; i++) { const n = refreshVss({ shares: cur.shares, commitments: cur.commitments, k: 3 }); cur = { shares: n.shares, commitments: n.commitments }; } assert.ok(combineVss(cur.shares.slice(1, 4), 3, cur.commitments).equals(secret), 'four successive epochs');
});
test('RESHARING: new holder set and threshold (3-of-5 -> 4-of-7 -> 2-of-3), secret and C0 unchanged, old shares dead, bad old share refused', () => {
  const secret = randomBytes(32), d = dealVss(secret, 3, 5), a = reshareVss({ oldShares: d.shares.slice(1, 4), commitments: d.commitments, k: 3, newK: 4, newN: 7 });
  assert.equal(a.k, 4); assert.equal(a.shares.length, 7); assert.equal(a.commitments.length, 4); assert.equal(a.commitments[0], d.commitments[0]);
  for (const sub of subsets(a.shares, 4).slice(0, 12)) assert.ok(combineVss(sub, 4, a.commitments).equals(secret));
  assert.throws(() => combineVss(a.shares.slice(0, 3), 4, a.commitments), { code: 'SHAMIR_INSUFFICIENT' });
  const b = reshareVss({ oldShares: a.shares.slice(0, 4), commitments: a.commitments, k: 4, newK: 2, newN: 3 }); assert.ok(combineVss(b.shares.slice(1, 3), 2, b.commitments).equals(secret));
  assert.ok(d.shares.every((s) => !verifyShare(s, b.commitments)));
  assert.throws(() => reshareVss({ oldShares: [{ ...d.shares[0], y: '2' }, d.shares[1], d.shares[2]], commitments: d.commitments, k: 3, newK: 2, newN: 3 }), { code: 'SHARE_INVALID' });
  assert.throws(() => reshareVss({ oldShares: d.shares.slice(0, 2), commitments: d.commitments, k: 3, newK: 2, newN: 3 }), { code: 'SHAMIR_INSUFFICIENT' });
});
test('OWNER KEY: refreshed shares still unwrap DEKs wrapped BEFORE the refresh (the public key and the wraps never change)', () => {
  const o = createOwnerVss({ k: 3, n: 5 }), dek = newSessionKey(), entry = o.publicRecipient.wrap(dek, 'h1');
  const d = o.shares.map((s) => decodeVssShare(s)), r = refreshVss({ shares: d, commitments: o.commitments, k: 3 }), fresh = r.shares.map((s) => encodeVssShare(s, 3));
  assert.ok(ownerRecipientFromVss('owner-recovery', fresh.slice(2, 5), r.commitments).unwrap(entry, 'h1').equals(dek));
  assert.ok(ownerRecipientFromVss('owner-recovery', o.shares.slice(0, 3), o.commitments).unwrap(entry, 'h1').equals(dek), 'old epoch still works until destroyed: destroy old shares physically');
  assert.throws(() => ownerRecipientFromVss('owner-recovery', [o.shares[0], o.shares[1], fresh[2]], r.commitments), (e) => ['SHARE_GENERATION_MIX', 'SHARE_INVALID'].includes(e.code));
  assert.throws(() => ownerRecipientFromVss('owner-recovery', o.shares.slice(0, 2), o.commitments), { code: 'SHAMIR_INSUFFICIENT' });
});

test('GF(256) scheme: refresh keeps the secret; old+new mixes are rejected by the checksum; hash commitments catch substitution but NOT a dishonest dealer', () => {
  const secret = randomBytes(32), shares = split(secret, 3, 5).map(encodeShare), fresh = refreshShares256(shares, 3);
  assert.ok(combineShares(fresh.slice(0, 3)).equals(secret)); assert.ok(combineShares(fresh.slice(2, 5)).equals(secret)); assert.notDeepEqual(fresh, shares);
  assert.throws(() => combineShares([shares[0], shares[1], fresh[2]]), { code: 'SHAMIR_CHECK_FAILED' });
  const list = hashCommitments256(shares, 'ceremony-1'); assert.ok(shares.every((s) => verifyHashCommitment256(s, list, 'ceremony-1'))); assert.ok(!verifyHashCommitment256(fresh[0], list, 'ceremony-1'), 'refreshed share is not in the old list');
  const sub = shares[0].replace(/\.[A-Za-z0-9+/=]+\.([0-9a-f]{8})$/, (m, c) => `.${Buffer.alloc(32, 7).toString('base64')}.${c}`); assert.ok(!verifyHashCommitment256(sub, list, 'ceremony-1'));
  // dishonest dealer: commitments over inconsistent shares verify happily; only a reconstruction cross-check (combineShares extra-share check) notices
  const evil = shares.map((s) => s); evil[4] = split(randomBytes(32), 3, 5).map(encodeShare)[4]; const elist = hashCommitments256(evil, 'c'); assert.ok(verifyHashCommitment256(evil[4], elist, 'c'), 'hash commitment CANNOT detect a dishonest dealer');
  assert.throws(() => combineShares(evil), (e) => e.name === 'PresError', 'only reconstruction with extra shares notices');
});

test('threshold table: loss tolerance, collusion size and availability/compromise probabilities are computed, monotone and match hand values', () => {
  const t = thresholdTable({ pAvail: 0.9, pComp: 0.05 }), row = (n, k) => t.find((r) => r.n === n && r.k === k);
  assert.equal(t.length, 2 + 4 + 6); assert.equal(row(5, 3).loss_tolerance, 2); assert.equal(row(5, 3).collusion_min, 3); assert.equal(row(3, 2).loss_tolerance, 1);
  assert.ok(Math.abs(row(3, 2).availability - (3 * 0.81 * 0.1 + 0.729)) < 1e-12); assert.ok(Math.abs(probAtLeast(5, 3, 0.9) - 0.99144) < 1e-4);
  for (const n of [3, 5, 7]) for (let k = 2; k < n; k++) { assert.ok(row(n, k).availability > row(n, k + 1).availability); assert.ok(row(n, k).compromise > row(n, k + 1).compromise); }
  assert.ok(row(5, 3).compromise < row(3, 2).compromise && row(7, 4).availability > row(7, 6).availability);
});
test('share envelopes: tamper-evident digital seal; stale-generation, edited and foreign shares are rejected; quorum drill proves recoverability without returning the secret', () => {
  const o = createOwnerVss({ k: 3, n: 5 }), envs = o.shares.map((s, i) => makeShareEnvelope({ shareString: s, holder: `holder-${i + 1}`, serial: `S-${i + 1}`, commitments: o.commitments, ceremony: 'c-2026-11' }));
  assert.ok(envs.every((e) => verifyShareEnvelope(e, o.commitments).ok));
  const edited = { ...envs[0], holder: 'someone-else' }; assert.equal(verifyShareEnvelope(edited, o.commitments).code, 'ENVELOPE_TAMPERED');
  const forged = { ...envs[1], share: envs[2].share }; delete forged.seal; assert.equal(verifyShareEnvelope({ ...forged, seal: 'x' }, o.commitments).ok, false);
  const reseal = (e) => { const { seal, ...b } = e; return makeShareEnvelope({ shareString: b.share, holder: b.holder, serial: b.serial, commitments: o.commitments, ceremony: b.ceremony }); };
  const swapped = reseal({ ...envs[1], share: dealVss(randomBytes(32), 3, 5).shares.map((s) => encodeVssShare(s, 3))[1] }); assert.equal(verifyShareEnvelope(swapped, o.commitments).code, 'SHARE_INVALID', 'attacker re-seals with a foreign share: Feldman check catches it');
  const r = refreshVss({ shares: o.shares.map(decodeVssShare), commitments: o.commitments, k: 3 }); assert.equal(verifyShareEnvelope(envs[0], r.commitments).code, 'STALE_OR_FOREIGN_GENERATION');
  const drill = runRecoveryDrill({ envelopes: envs.slice(0, 3), commitments: o.commitments, ownerPublic: o.publicRecipient, k: 3 }); assert.deepEqual([drill.quorum_ok, drill.roundtrip_ok], [true, true]); assert.ok(!JSON.stringify(drill).match(/nxv1/));
  const d2 = runRecoveryDrill({ envelopes: [envs[0], edited, envs[2]], commitments: o.commitments, ownerPublic: o.publicRecipient, k: 3 }); assert.equal(d2.quorum_ok, false); assert.equal(d2.missing_for_quorum, 1); assert.equal(d2.invalid[0].code, 'ENVELOPE_TAMPERED');
  const d3 = runRecoveryDrill({ envelopes: [envs[0], envs[1], envs[3], envs[4]], commitments: o.commitments, ownerPublic: o.publicRecipient, k: 3 }); assert.equal(d3.roundtrip_ok, true, 'any 3 of 5, losing 2 holders');
});
