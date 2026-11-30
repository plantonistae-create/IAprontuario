import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { split, combineShares, encodeShare, decodeShare, gfMul, gfDiv, interpolate } from '../../preservation/shamir.mjs';
import { Rng } from '../../preservation/util.mjs';

const enc = (sh) => sh.map(encodeShare);

test('GF(256): AES vectors, inverses and distributivity', () => {
  assert.equal(gfMul(0x57, 0x83), 0xc1); // FIPS-197 example
  for (let a = 1; a < 256; a++) { assert.equal(gfDiv(gfMul(a, 7), 7), a); assert.equal(gfMul(a, gfDiv(1, a)), 1); }
  for (let i = 0; i < 200; i++) { const a = i * 7 % 256, b = i * 13 % 256, c = i * 31 % 256; assert.equal(gfMul(a, b ^ c), gfMul(a, b) ^ gfMul(a, c)); }
});
test('split/combine: every k-subset of n recovers the secret (2-of-3, 3-of-5)', () => {
  const secret = randomBytes(32);
  for (const [k, n] of [[2, 3], [3, 5]]) {
    const sh = enc(split(secret, k, n)); const idx = [...Array(n).keys()];
    const subsets = (arr, m) => (m === 0 ? [[]] : arr.flatMap((x, i) => subsets(arr.slice(i + 1), m - 1).map((r) => [x, ...r])));
    for (const sub of subsets(idx, k)) assert.ok(combineShares(sub.map((i) => sh[i])).equals(secret));
    assert.ok(combineShares(sh).equals(secret), 'more than k also fine');
  }
});
test('fewer than k shares is refused, and k-1 shares do not determine the secret', () => {
  const secret = randomBytes(16), sh = split(secret, 3, 5);
  assert.throws(() => combineShares(enc(sh.slice(0, 2))), { code: 'SHAMIR_INSUFFICIENT' });
  assert.throws(() => combineShares([]), { code: 'SHAMIR_INSUFFICIENT' });
  // information-theoretic sanity: with k-1 real shares, ANY target secret is consistent with some k-th share
  const target = randomBytes(16), two = sh.slice(0, 2);
  const fake = { x: 9, k: 3, check: '00000000', y: Buffer.alloc(16) };
  for (let j = 0; j < 16; j++) { // solve for y9 so that interpolation of {x1,x2,x9} at 0 hits target[j]
    let found = false;
    for (let y = 0; y < 256 && !found; y++) { fake.y[j] = y; const probe = interpolate([...two, fake]); if (probe[j] === target[j]) found = true; }
    assert.ok(found, 'every secret byte is reachable => 2 shares leak nothing');
  }
});
test('wrong, tampered, duplicated and mixed shares are detected (never silently wrong)', () => {
  const a = split(randomBytes(32), 2, 3), b = split(randomBytes(32), 2, 3);
  const bad = { ...a[1], y: Buffer.from(a[1].y) }; bad.y[0] ^= 1;
  assert.throws(() => combineShares([a[0], bad]), { code: 'SHAMIR_CHECK_FAILED' });
  assert.throws(() => combineShares([a[0], a[0]]), { code: 'SHAMIR_DUPLICATE' });
  assert.throws(() => combineShares([a[0], b[1]]), { code: 'SHAMIR_INCONSISTENT' });
  const s3 = split(randomBytes(32), 2, 4), poisoned = { ...s3[3], y: Buffer.from(s3[3].y) }; poisoned.y[5] ^= 0x40;
  assert.throws(() => combineShares([s3[0], s3[1], poisoned]), { code: 'SHAMIR_CHECK_FAILED' }, 'a bad share beyond k is still caught');
  for (const junk of ['', 'nxs1', 'nxs1.2.1.@@@.abcdef12', 'nxs1.2.0.AAAA.abcdef12', 'nxs1.1.1.AAAA.abcdef12']) assert.throws(() => decodeShare(junk), { code: 'SHARE_MALFORMED' });
});
test('parameter validation and encode/decode round-trip', () => {
  for (const [k, n] of [[1, 3], [4, 3], [2, 256], [2.5, 3]]) assert.throws(() => split(randomBytes(4), k, n), { code: 'SHAMIR_PARAMS' });
  assert.throws(() => split(Buffer.alloc(0), 2, 3), { code: 'SHAMIR_EMPTY' });
  const s = split(Buffer.from('hello'), 2, 3)[1], d = decodeShare(encodeShare(s)); assert.deepEqual(d, s);
});
test('seeded randomness makes shares reproducible; real randomness makes them differ', () => {
  const secret = Buffer.from('0123456789abcdef'), mkRand = () => { const r = new Rng('x'); return (n) => r.bytes(n); };
  assert.deepEqual(enc(split(secret, 2, 3, mkRand())), enc(split(secret, 2, 3, mkRand())));
  assert.notDeepEqual(enc(split(secret, 2, 3)), enc(split(secret, 2, 3)));
});
