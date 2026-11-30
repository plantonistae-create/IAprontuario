// Shamir secret sharing from scratch over GF(2^8) (AES polynomial 0x11b, generator 3). k-of-n, n<=255.
// Share string: nxs1.<k>.<x>.<base64 y>.<check>, check = first 8 hex of sha256(secret) so wrong/insufficient share sets are DETECTED, not silently wrong.
import { randomBytes } from 'node:crypto';
import { PresError, sha256, b64, unb64 } from './util.mjs';

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; const xt = ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff; x = x ^ xt; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
export const gfMul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
export const gfDiv = (a, b) => { if (!b) throw new PresError('GF_DIV_ZERO'); return a ? EXP[LOG[a] + 255 - LOG[b]] : 0; };

/** @returns {{x:number,y:Buffer,k:number,check:string}[]} */
export function split(secret, k, n, rand = randomBytes) {
  const s = Buffer.from(secret);
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 2 || n < k || n > 255) throw new PresError('SHAMIR_PARAMS', `k=${k} n=${n}`);
  if (!s.length) throw new PresError('SHAMIR_EMPTY');
  const check = sha256(s).slice(0, 8), shares = Array.from({ length: n }, (_, i) => ({ x: i + 1, y: Buffer.alloc(s.length), k, check }));
  for (let j = 0; j < s.length; j++) {
    const coef = [s[j], ...rand(k - 1)];
    for (const sh of shares) { let acc = 0; for (let d = k - 1; d >= 0; d--) acc = gfMul(acc, sh.x) ^ coef[d]; sh.y[j] = acc; }
  }
  return shares;
}

/** Lagrange interpolation at 0 over the supplied (distinct-x) shares. No verification: see combineShares. */
export function interpolate(shares) {
  const len = shares[0].y.length, out = Buffer.alloc(len);
  for (let j = 0; j < len; j++) {
    let acc = 0;
    for (let i = 0; i < shares.length; i++) {
      let num = 1, den = 1;
      for (let m = 0; m < shares.length; m++) if (m !== i) { num = gfMul(num, shares[m].x); den = gfMul(den, shares[i].x ^ shares[m].x); }
      acc ^= gfMul(shares[i].y[j], gfDiv(num, den));
    }
    out[j] = acc;
  }
  return out;
}

export const encodeShare = (s) => `nxs1.${s.k}.${s.x}.${b64(s.y)}.${s.check}`;
export function decodeShare(str) {
  const m = /^nxs1\.(\d{1,3})\.(\d{1,3})\.([A-Za-z0-9+/=]+)\.([0-9a-f]{8})$/.exec(String(str));
  if (!m) throw new PresError('SHARE_MALFORMED');
  const x = +m[2], k = +m[1]; if (x < 1 || x > 255 || k < 2) throw new PresError('SHARE_MALFORMED');
  return { k, x, y: unb64(m[3]), check: m[4] };
}

/** Combine encoded or decoded shares; throws on too few, duplicate x, inconsistent params, or checksum mismatch (wrong share). */
export function combineShares(input) {
  const shares = input.map((s) => (typeof s === 'string' ? decodeShare(s) : s));
  if (!shares.length) throw new PresError('SHAMIR_INSUFFICIENT', 'no shares');
  const { k, check } = shares[0], len = shares[0].y.length;
  if (shares.some((s) => s.k !== k || s.check !== check || s.y.length !== len)) throw new PresError('SHAMIR_INCONSISTENT');
  if (new Set(shares.map((s) => s.x)).size !== shares.length) throw new PresError('SHAMIR_DUPLICATE');
  if (shares.length < k) throw new PresError('SHAMIR_INSUFFICIENT', `${shares.length}<${k}`);
  const secret = interpolate(shares.slice(0, k));
  if (sha256(secret).slice(0, 8) !== check) throw new PresError('SHAMIR_CHECK_FAILED', 'wrong or corrupted share');
  // extra shares beyond k must agree too (detects a single bad share among > k)
  for (const extra of shares.slice(k)) if (!interpolate([...shares.slice(0, k - 1), extra]).equals(secret)) throw new PresError('SHAMIR_CHECK_FAILED', 'inconsistent extra share');
  return secret;
}
