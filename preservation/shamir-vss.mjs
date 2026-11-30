// Verifiable + proactive secret sharing (node:crypto + BigInt only).
//  * Feldman VSS over the RFC 3526 2048-bit MODP group (node:crypto.getDiffieHellman('modp14') supplies the safe prime p = 2q+1; g = 4 generates the order-q subgroup).
//    Dealer publishes commitments C_j = g^{a_j}; any holder checks its OWN share g^y == prod_j C_j^{x^j}, so a cheating dealer or a corrupted share is detected without
//    any other holder. HONEST LIMITS: Feldman is computationally (not information-theoretically) hiding: C_0 = g^secret is public, so a secret drawn from a small space would be guessable;
//    here the secret is a uniform 256-bit X25519 key (DL in this group is ~2^112 work for a 256-bit exponent via generic algorithms; this is a lab choice, not an audited parameter set).
//    It does NOT make the HOLDERS trustworthy: k colluding holders still reconstruct. It authenticates shares, not people.
//  * Proactive REFRESH: every holder deals a zero-constant polynomial (commitment to 0 is checked), shares are summed => new shares, SAME secret,
//    old shares become useless in combination with new ones (an adversary must compromise k holders within ONE epoch).
//  * RESHARING to a new (k', n') holder set (Desmedt-Jajodia style) with verifiable sub-shares and an invariant check C'_0 == C_0.
//  * The existing GF(256) scheme (shamir.mjs) gets an unverified refresh() and a hash-commitment list (detects corruption/substitution, NOT a cheating dealer).
// Not implemented (stated plainly): a distributed key generation without a trusted dealer, complaint/blame rounds with signatures, authenticated channels between holders,
// side-channel resistance (BigInt arithmetic is not constant-time). The lab dealer is trusted at the ceremony.
import { getDiffieHellman, randomBytes } from 'node:crypto';
import { PresError, sha256, canonical } from './util.mjs';

const dh = getDiffieHellman('modp14');
export const P = BigInt(`0x${dh.getPrime('hex')}`), Q = (P - 1n) / 2n, G = 4n;
const mod = (a, m) => ((a % m) + m) % m;
export function modpow(b, e, m) { let r = 1n; b = mod(b, m); while (e > 0n) { if (e & 1n) r = (r * b) % m; b = (b * b) % m; e >>= 1n; } return r; }
const inv = (a, m) => modpow(mod(a, m), m - 2n, m); // m prime
const toBig = (buf) => BigInt(`0x${Buffer.from(buf).toString('hex') || '0'}`);
const fromBig = (n, len) => Buffer.from(n.toString(16).padStart(len * 2, '0'), 'hex');
const randQ = (rand = randomBytes) => mod(toBig(rand(264)), Q - 1n) + 1n; // uniform enough: 2112 random bits reduced mod a 2047-bit modulus
const hex = (n) => n.toString(16);

const evalPoly = (coef, x) => { let acc = 0n; for (let d = coef.length - 1; d >= 0; d--) acc = mod(acc * BigInt(x) + coef[d], Q); return acc; };
const commit = (coef) => coef.map((a) => hex(modpow(G, a, P)));
export function verifyShareAgainst(x, y, commitments) {
  let rhs = 1n; const bx = BigInt(x);
  for (let j = 0; j < commitments.length; j++) rhs = (rhs * modpow(BigInt(`0x${commitments[j]}`), modpow(bx, BigInt(j), Q), P)) % P;
  return modpow(G, y, P) === rhs;
}
export const commitmentsDigest = (c) => sha256(canonical(c)).slice(0, 32);

/** Deal a 32-byte secret. Returns {k,n,gen,commitments:[hex], shares:[{x,y:bigint-hex,gen}]}. */
export function dealVss(secret, k, n, { rand = randomBytes, gen = 0 } = {}) {
  const s = Buffer.from(secret); if (s.length !== 32) throw new PresError('VSS_SECRET_LEN', 'lab VSS carries exactly 32 bytes');
  if (!Number.isInteger(k) || !Number.isInteger(n) || k < 2 || n < k || n > 64) throw new PresError('SHAMIR_PARAMS');
  const a0 = toBig(s); if (a0 >= Q) throw new PresError('VSS_SECRET_RANGE');
  const coef = [a0, ...Array.from({ length: k - 1 }, () => randQ(rand))], commitments = commit(coef);
  return { k, n, gen, commitments, shares: Array.from({ length: n }, (_, i) => ({ x: i + 1, y: hex(evalPoly(coef, i + 1)), gen })) };
}
export const verifyShare = (share, commitments) => verifyShareAgainst(share.x, BigInt(`0x${share.y}`), commitments);

/** Combine >=k shares. If commitments are given, every share is verified first and invalid ones are named (never silently used). */
export function combineVss(shares, k, commitments = null) {
  if (new Set(shares.map((s) => s.x)).size !== shares.length) throw new PresError('SHAMIR_DUPLICATE');
  if (new Set(shares.map((s) => s.gen)).size > 1) throw new PresError('SHARE_GENERATION_MIX', 'shares from different refresh epochs');
  let use = shares;
  if (commitments) { const bad = shares.filter((s) => !verifyShare(s, commitments)).map((s) => s.x); if (bad.length) { use = shares.filter((s) => !bad.includes(s.x)); if (use.length < k) throw new PresError('SHARE_INVALID', `shares ${bad.join(',')} fail verification`); } }
  if (use.length < k) throw new PresError('SHAMIR_INSUFFICIENT', `${use.length}<${k}`);
  const sub = use.slice(0, k), secret = lagrangeAt0(sub.map((s) => [BigInt(s.x), BigInt(`0x${s.y}`)]));
  if (secret >= (1n << 256n)) throw new PresError('SHAMIR_CHECK_FAILED', 'reconstructed value out of range (wrong or mixed shares)');
  if (commitments && modpow(G, secret, P) !== BigInt(`0x${commitments[0]}`)) throw new PresError('SHAMIR_CHECK_FAILED', 'secret does not match commitment C0');
  return fromBig(secret, 32);
}
function lagrangeAt0(pts) {
  let acc = 0n;
  for (let i = 0; i < pts.length; i++) { let num = 1n, den = 1n; for (let m = 0; m < pts.length; m++) if (m !== i) { num = mod(num * pts[m][0], Q); den = mod(den * (pts[m][0] - pts[i][0]), Q); } acc = mod(acc + pts[i][1] * num * inv(den, Q), Q); }
  return acc;
}
const lambdaAt0 = (xs, i) => { let num = 1n, den = 1n; for (let m = 0; m < xs.length; m++) if (m !== i) { num = mod(num * BigInt(xs[m]), Q); den = mod(den * BigInt(xs[m] - xs[i]), Q); } return mod(num * inv(den, Q), Q); };

export const encodeVssShare = (s, k) => `nxv1.${k}.${s.x}.${s.gen}.${s.y}`;
export function decodeVssShare(str) { const m = /^nxv1\.(\d{1,2})\.(\d{1,3})\.(\d{1,6})\.([0-9a-f]{1,520})$/.exec(String(str)); if (!m) throw new PresError('SHARE_MALFORMED'); if (+m[2] < 1 || +m[2] > 64 || +m[1] < 2 || +m[1] > 64) throw new PresError('SHARE_MALFORMED'); return { k: +m[1], x: +m[2], gen: +m[3], y: m[4] }; }

/**
 * Proactive refresh protocol, simulated in one process. `byzantine` = {dealerX: 'nonzero-constant'|'bad-subshare'} lets tests model a cheating holder.
 * Returns {shares, commitments, gen, disqualified:[x], transcript}. Dealers that fail checks are excluded; the secret is unchanged (C'_0 == C_0 asserted).
 */
export function refreshVss({ shares, commitments, k, rand = randomBytes, byzantine = {} }) {
  const xs = shares.map((s) => s.x), gen = shares[0].gen + 1, disq = [], valid = [];
  for (const s of shares) if (!verifyShare(s, commitments)) throw new PresError('SHARE_INVALID', `holder ${s.x} presents an invalid share; refresh refused`);
  const deals = xs.map((dx) => {
    const coef = [0n, ...Array.from({ length: k - 1 }, () => randQ(rand))];
    if (byzantine[dx] === 'nonzero-constant') coef[0] = randQ(rand); // would silently shift the secret
    const C = commit(coef), D0zero = byzantine[dx] === 'nonzero-constant' ? C[0] : '1';
    const subs = xs.map((x) => ({ x, v: evalPoly(coef, x) })); if (byzantine[dx] === 'bad-subshare') subs[0].v = mod(subs[0].v + 1n, Q);
    return { dealer: dx, C: [D0zero, ...C.slice(1)], subs };
  });
  for (const d of deals) {
    const zeroOk = BigInt(`0x${d.C[0]}`) === 1n, subsOk = d.subs.every((sb) => verifyShareAgainst(sb.x, sb.v, d.C));
    if (!zeroOk || !subsOk) disq.push(d.dealer); else valid.push(d);
  }
  const newShares = shares.map((s) => ({ x: s.x, gen, y: hex(valid.reduce((acc, d) => mod(acc + d.subs.find((sb) => sb.x === s.x).v, Q), BigInt(`0x${s.y}`))) }));
  const newC = commitments.map((c, j) => (j === 0 ? c : hex(valid.reduce((acc, d) => (acc * BigInt(`0x${d.C[j]}`)) % P, BigInt(`0x${c}`)))));
  if (newC[0] !== commitments[0]) throw new PresError('REFRESH_INVARIANT', 'C0 changed');
  for (const s of newShares) if (!verifyShare(s, newC)) throw new PresError('REFRESH_INVARIANT', `new share ${s.x} fails verification`);
  return { shares: newShares, commitments: newC, gen, disqualified: disq, transcript: commitmentsDigest(deals.map((d) => ({ dealer: d.dealer, C: d.C }))) };
}

/** Reshare to a NEW holder set/threshold using any >=k old holders. New shares verify against new commitments; C'_0 must equal C_0. */
export function reshareVss({ oldShares, commitments, k, newK, newN, rand = randomBytes }) {
  if (newK < 2 || newN < newK || newN > 64) throw new PresError('SHAMIR_PARAMS');
  const S = oldShares.slice(0, k); if (S.length < k) throw new PresError('SHAMIR_INSUFFICIENT');
  for (const s of S) if (!verifyShare(s, commitments)) throw new PresError('SHARE_INVALID', `old holder ${s.x}`);
  const xs = S.map((s) => s.x), lam = xs.map((_, i) => lambdaAt0(xs, i)), gen = S[0].gen + 1;
  const deals = S.map((s) => { const coef = [BigInt(`0x${s.y}`), ...Array.from({ length: newK - 1 }, () => randQ(rand))]; return { x: s.x, C: commit(coef), subs: Array.from({ length: newN }, (_, m) => ({ x: m + 1, v: evalPoly(coef, m + 1) })) }; });
  // consistency of each old holder's contribution with the published old commitments: E_i,0 must equal g^{y_i}
  for (const d of deals) { if (!d.subs.every((sb) => verifyShareAgainst(sb.x, sb.v, d.C))) throw new PresError('RESHARE_BAD_SUBSHARE', `holder ${d.x}`); }
  const shares = Array.from({ length: newN }, (_, m) => ({ x: m + 1, gen, y: hex(deals.reduce((acc, d, i) => mod(acc + lam[i] * d.subs[m].v, Q), 0n)) }));
  const newC = Array.from({ length: newK }, (_, j) => hex(deals.reduce((acc, d, i) => (acc * modpow(BigInt(`0x${d.C[j]}`), lam[i], P)) % P, 1n)));
  if (newC[0] !== commitments[0]) throw new PresError('REFRESH_INVARIANT', 'C0 changed by resharing');
  for (const s of shares) if (!verifyShare(s, newC)) throw new PresError('REFRESH_INVARIANT', `new share ${s.x}`);
  return { k: newK, n: newN, gen, shares, commitments: newC };
}

// ---------- GF(256) scheme (shamir.mjs): refresh + hash commitments (weaker, no dealer-cheating protection) ----------
import { decodeShare, encodeShare, gfMul } from './shamir.mjs';
/** Refresh ALL n shares at once (a subset refresh would leave the others stale and unusable together). Same secret. */
export function refreshShares256(shareStrings, k, rand = randomBytes) {
  const sh = shareStrings.map((s) => (typeof s === 'string' ? decodeShare(s) : s)), len = sh[0].y.length;
  if (sh.some((s) => s.k !== k)) throw new PresError('SHAMIR_INCONSISTENT');
  const out = sh.map((s) => ({ ...s, y: Buffer.from(s.y) }));
  for (let j = 0; j < len; j++) { const coef = [0, ...rand(k - 1)]; for (const s of out) { let acc = 0; for (let d = k - 1; d >= 0; d--) acc = gfMul(acc, s.x) ^ coef[d]; s.y[j] ^= acc; } }
  return out.map(encodeShare);
}
/** Dealer-published commitment list: detects corrupted/substituted shares (holder or custodian side), not a malicious dealer. */
export const hashCommitments256 = (shareStrings, salt) => shareStrings.map((s) => { const d = decodeShare(s); return sha256(`${salt}|${d.x}|${d.y.toString('base64')}`).slice(0, 32); });
export const verifyHashCommitment256 = (shareString, list, salt) => { const d = decodeShare(shareString); return list.includes(sha256(`${salt}|${d.x}|${d.y.toString('base64')}`).slice(0, 32)); };
