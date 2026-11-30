// Signed, append-only, versioned, hash-chained manifest. One provider object per record: m/<handle>/<index> (never rewritten).
// Record = {v,handle,index,prev,type,body,ts,hash,sig}; hash = sha256(canonical(record w/o hash,sig)); sig = Ed25519(hash).
// Types: init | chunk | seal | revoke | rewrap (new keyring after custodian key rotation; allowed after seal; data is NOT re-encrypted). init pins purpose + rights: assistential only, NO training/export/evaluation rights.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { PresError, sha256, canonical, b64, unb64, pad } from './util.mjs';

export const GENESIS = '0'.repeat(64);
export const PURPOSE = 'assistential_preservation';
export const NO_RIGHTS = Object.freeze({ training: false, evaluation: false, export: false, secondary_use: false });
const ED_SPKI = Buffer.from('302a300506032b6570032100', 'hex');
export const manifestKey = (handle, index) => `m/${handle}/${pad(index)}`;
export const manifestPrefix = (handle) => `m/${handle}/`;

export class ManifestSigner {
  #priv;
  constructor() { const kp = generateKeyPairSync('ed25519'); this.#priv = kp.privateKey; this.pub = b64(kp.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)); this.fingerprint = sha256(Buffer.from(this.pub, 'base64')).slice(0, 32); }
  sign(hashHex) { return b64(edSign(null, Buffer.from(hashHex, 'hex'), this.#priv)); }
}
const pubKey = (pubB64) => createPublicKey({ key: Buffer.concat([ED_SPKI, unb64(pubB64)]), format: 'der', type: 'spki' });
export const fingerprintOf = (pubB64) => sha256(unb64(pubB64)).slice(0, 32);
const unsigned = (r) => ({ v: r.v, handle: r.handle, index: r.index, prev: r.prev, type: r.type, body: r.body, ts: r.ts });

export function makeRecord(signer, { handle, index, prev, type, body, ts }) {
  const rec = { v: 1, handle, index, prev, type, body, ts }, hash = sha256(canonical(rec));
  return { ...rec, hash, sig: signer.sign(hash) };
}
export const initBody = ({ pub, keyring, ctx_enc }) => ({ pub, keyring, ctx_enc, purpose: PURPOSE, rights: { ...NO_RIGHTS } });
export const encodeRecord = (rec) => Buffer.from(canonical(rec));

/**
 * Verify an ordered list of manifest records (as read from key order).
 * opts: handle (expected), pinnedFingerprint (out-of-band signer pin), anchor {index,hash} (last known head, detects rollback/truncation/fork)
 * Returns {ok, errors:[{code,index}], prefix (valid records before the first error), head, init, chunks:Map, sealed, expected, revoked:Set, warnings}
 */
export function verifyManifest(records, { handle, pinnedFingerprint = null, anchor = null } = {}) {
  const errors = [], warnings = [], chunks = new Map(), revoked = new Set(), prefix = [];
  const keyrings = []; let init = null, sealed = false, expected = null, stop = false, pub = null;
  const err = (code, index) => { errors.push({ code, index }); stop = true; };
  const seen = new Set();
  for (let i = 0; i < records.length && !stop; i++) {
    const r = records[i];
    if (!r || typeof r !== 'object' || typeof r.hash !== 'string' || typeof r.sig !== 'string' || typeof r.type !== 'string') { err('MALFORMED', i); break; }
    if (handle && r.handle !== handle) { err('WRONG_SESSION', i); break; }
    if (sha256(canonical(unsigned(r))) !== r.hash) { err('TAMPERED', i); break; }
    if (r.index !== i) { err(seen.has(r.index) ? 'REPLAYED_RECORD' : r.index > i ? 'GAP' : 'REORDERED', i); break; }
    seen.add(r.index);
    if (i === 0) {
      if (r.type !== 'init' || r.prev !== GENESIS) { err('NO_INIT', i); break; }
      const b = r.body ?? {};
      if (typeof b.pub !== 'string') { err('NO_SIGNER', i); break; }
      pub = b.pub;
      if (pinnedFingerprint && fingerprintOf(pub) !== pinnedFingerprint) { err('SIGNER_MISMATCH', i); break; }
      if (b.purpose !== PURPOSE || canonical(b.rights) !== canonical(NO_RIGHTS)) { err('RIGHTS_ESCALATION', i); break; }
      init = b; keyrings.push(b.keyring);
    } else if (r.prev !== prefix[i - 1].hash) { err('CHAIN_BROKEN', i); break; }
    let sigOk = false; try { sigOk = edVerify(null, Buffer.from(r.hash, 'hex'), pubKey(pub), unb64(r.sig)); } catch { sigOk = false; }
    if (!sigOk) { err('BAD_SIGNATURE', i); break; }
    if (sealed && r.type !== 'revoke' && r.type !== 'rewrap') { err('RECORD_AFTER_SEAL', i); break; }
    if (r.type === 'chunk') {
      const { seq, digest, size } = r.body ?? {};
      if (!Number.isInteger(seq) || seq < 0 || typeof digest !== 'string') { err('MALFORMED', i); break; }
      const old = chunks.get(seq);
      if (old && old.digest !== digest) { err('CHUNK_CONFLICT', i); break; }
      if (old) warnings.push({ code: 'DUPLICATE_CHUNK_RECORD', index: i }); else chunks.set(seq, { digest, size, index: i });
    } else if (r.type === 'seal') {
      expected = r.body?.expected_chunks; sealed = true;
      if (!Number.isInteger(expected) || expected < 0) { err('MALFORMED', i); break; }
      for (let s = 0; s < expected; s++) if (!chunks.has(s)) { err('SEAL_COUNT_MISMATCH', i); break; }
      if (!stop && chunks.size !== expected) err('SEAL_COUNT_MISMATCH', i);
      if (stop) break;
    } else if (r.type === 'revoke') { if (typeof r.body?.recipient_id !== 'string') { err('MALFORMED', i); break; } revoked.add(r.body.recipient_id); }
    else if (r.type === 'rewrap') { if (!Array.isArray(r.body?.keyring) || !r.body.keyring.length) { err('MALFORMED', i); break; } keyrings.push(r.body.keyring); }
    else if (r.type !== 'init') { err('UNKNOWN_TYPE', i); break; }
    prefix.push(r);
  }
  const head = prefix.length ? { index: prefix.length - 1, hash: prefix[prefix.length - 1].hash } : null;
  if (anchor && !stop) {
    if (!head || head.index < anchor.index) err('TRUNCATED_OR_ROLLED_BACK', head ? head.index : -1);
    else if (prefix[anchor.index].hash !== anchor.hash) err('FORK', anchor.index);
  }
  return { ok: errors.length === 0 && records.length > 0, errors, warnings, prefix, head, init, chunks, sealed, expected, revoked, keyrings, length: records.length };
}

/** Compare two manifest copies: identical, one strictly ahead, or forked (same index, different hash). */
export function detectFork(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i].hash !== b[i].hash) return { forked: true, at: i };
  return { forked: false, ahead: a.length === b.length ? null : a.length > b.length ? 'a' : 'b' };
}

/** Read all manifest records from one provider in key order (unparseable objects become null so verify flags them). */
export async function readManifest(provider, handle) {
  const keys = await provider.list(manifestPrefix(handle)), out = [];
  for (const k of keys) { const raw = await provider.get(k); if (!raw) { out.push(null); continue; } try { out.push(JSON.parse(raw.toString())); } catch { out.push(null); } }
  return out;
}
export async function discoverHandles(provider) {
  const set = new Set(); for (const k of await provider.list('m/')) set.add(k.split('/')[1]); return [...set].sort();
}
