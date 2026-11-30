// Key-custodian service interface + a local fake. SEGREGATION BY CONSTRUCTION:
//  * wrap is DEVICE-LOCAL: the custodian publishes an X25519 public key per key version; the device encrypts the per-session DEK to it (ECIES).
//    The plaintext DEK therefore never leaves the device.
//  * unwrap is OBLIVIOUS: the device sends only the ephemeral public key; the custodian returns X25519(priv, eph) (the real-world analogue is a
//    KMS "derive shared secret" call on an asymmetric key). The custodian never sees the DEK, a chunk, a manifest or a storage key. The device derives the KEK and opens the DEK.
//  * custodians refuse inputs that are not exactly a 32-byte ephemeral public key, so they cannot be used as a decryption oracle for bulk data.
// Operations: publicKey/versions, deriveSharedSecret (unwrap), rotate (new key version, old ones stay decrypt-capable), revokeHandle / revokePrincipal
// (stop FUTURE unwraps), disableVersion, destroyVersion / destroyAll (crypto-shredding).
// HONEST LIMIT: revocation cannot recall a DEK (or a shared secret) that a caller already obtained; it only stops future custodian calls.
import { generateKeyPairSync, diffieHellman, randomBytes } from 'node:crypto';
import { PresError, assertId, b64, unb64 } from '../util.mjs';
import { gcmSeal, gcmOpen, kdf, pubFromRaw, privFromRaw, rawPub } from '../envelope.mjs';

export const CUSTODIAN_METHODS = ['publicKeys', 'deriveSharedSecret', 'rotate', 'revokeHandle', 'revokePrincipal', 'disableVersion', 'destroyVersion', 'destroyAll'];
export const assertCustodian = (c) => { for (const m of ['id', 'provider', ...CUSTODIAN_METHODS]) if (!(m in c)) throw new PresError('BAD_CUSTODIAN', m); return c; };

export class FakeCustodian {
  #keys = new Map(); // version -> {priv: KeyObject|null, pub: Buffer, state: 'active'|'decrypt-only'|'disabled'|'destroyed'}
  #revokedHandles = new Set(); #revokedPrincipals = new Set(); #cur = 0;
  /** @param {{id:string, provider:string, allow?:string[], audit?:object, clock?:object}} o  allow = principals (devices) permitted to call. */
  constructor({ id, provider, allow = null, audit = null }) {
    this.id = assertId('custodian', id); this.provider = provider; this.allow = allow ? new Set(allow) : null; this.audit = audit; this.available = true;
    this.observed = []; this.calls = { derive: 0, rotate: 0 }; this.rotate();
  }
  #gate(principal, op, handle = null) {
    if (!this.available) throw new PresError('CUSTODIAN_UNAVAILABLE', this.id);
    if (this.allow && !this.allow.has(principal)) throw new PresError('CUSTODIAN_FORBIDDEN', `${this.id}:${principal}`);
    if (this.#revokedPrincipals.has(principal)) throw new PresError('CUSTODIAN_REVOKED', 'principal');
    if (handle !== null && this.#revokedHandles.has(handle)) throw new PresError('CUSTODIAN_REVOKED', 'handle');
    this.observed.push({ op, principal, handle }); // everything this custodian can ever learn: who asked, for which opaque handle
  }
  setAvailable(v) { this.available = !!v; }
  /** Public material only. */
  publicKeys() { return [...this.#keys].map(([version, k]) => ({ version, pub: b64(k.pub), state: k.state })); }
  currentVersion() { return this.#cur; }
  rotate({ principal = 'ops' } = {}) {
    if (this.#keys.size) this.#gate(principal, 'rotate');
    const kp = generateKeyPairSync('x25519'), priv = Buffer.from(kp.privateKey.export({ format: 'jwk' }).d, 'base64url');
    for (const k of this.#keys.values()) if (k.state === 'active') k.state = 'decrypt-only';
    this.#cur += 1; this.#keys.set(this.#cur, { priv: privFromRaw(priv), pub: rawPub(kp.publicKey), state: 'active' }); priv.fill(0); this.calls.rotate++; return this.#cur;
  }
  /** Unwrap step run at the custodian. Returns the raw 32-byte DH output, NOT the DEK. */
  deriveSharedSecret({ version, ephemeralPub, handle, principal }) {
    this.#gate(principal, 'derive', handle); const k = this.#keys.get(version);
    if (!k || k.state === 'destroyed') throw new PresError('KEY_VERSION_DESTROYED', `${this.id}@${version}`);
    if (k.state === 'disabled') throw new PresError('KEY_VERSION_DISABLED', `${this.id}@${version}`);
    const raw = unb64(ephemeralPub); if (raw.length !== 32) throw new PresError('CUSTODIAN_BAD_INPUT', 'only a 32-byte ephemeral public key is accepted');
    this.calls.derive++; this.audit?.append({ actor: principal, action: 'key_unwrap', target: handle, meta: { recipient: this.id } });
    return diffieHellman({ privateKey: k.priv, publicKey: pubFromRaw(raw) });
  }
  revokeHandle(handle) { this.#revokedHandles.add(handle); this.audit?.append({ actor: 'ops', action: 'key_revoke', target: handle, meta: { recipient: this.id } }); }
  revokePrincipal(p) { this.#revokedPrincipals.add(p); }
  disableVersion(v) { const k = this.#keys.get(v); if (!k) throw new PresError('NO_SUCH_VERSION'); if (k.state !== 'destroyed') k.state = 'disabled'; }
  enableVersion(v) { const k = this.#keys.get(v); if (k && k.state === 'disabled') k.state = v === this.#cur ? 'active' : 'decrypt-only'; }
  destroyVersion(v) { const k = this.#keys.get(v); if (!k) throw new PresError('NO_SUCH_VERSION'); k.priv = null; k.state = 'destroyed'; this.audit?.append({ actor: 'ops', action: 'key_destroy', meta: { recipient: this.id, gen: v } }); }
  destroyAll() { for (const v of this.#keys.keys()) this.destroyVersion(v); }
}

// ---------- device-side wrap/unwrap (ECIES to a custodian public key) ----------
const aadFor = (id, version, handle) => Buffer.from(`custodian-ecies-v1|${id}|${version}|${handle}`);
/** Device-local wrap to a custodian's CURRENT public key. The plaintext DEK is used only in this process. */
export function wrapForCustodian(custodian, dek, handle) {
  if (!Buffer.isBuffer(dek) || dek.length !== 32) throw new PresError('BAD_DEK');
  const cur = custodian.publicKeys().find((k) => k.state === 'active'); if (!cur) throw new PresError('CUSTODIAN_NO_ACTIVE_KEY', custodian.id);
  const eph = generateKeyPairSync('x25519'), shared = diffieHellman({ privateKey: eph.privateKey, publicKey: pubFromRaw(unb64(cur.pub)) }), epub = rawPub(eph.publicKey);
  return { recipient_id: custodian.id, kind: 'custodian-ecies', provider: custodian.provider, key_version: cur.version, wrapped: b64(Buffer.concat([epub, gcmSeal(kdf(shared, handle), aadFor(custodian.id, cur.version, handle), dek)])) };
}
/** Device-side unwrap: custodian returns only the DH output; the DEK is opened locally. */
export function unwrapFromCustodian(custodian, entry, handle, principal) {
  const w = unb64(entry.wrapped), shared = custodian.deriveSharedSecret({ version: entry.key_version, ephemeralPub: b64(w.subarray(0, 32)), handle, principal });
  try { return gcmOpen(kdf(shared, handle), aadFor(entry.recipient_id, entry.key_version, handle), w.subarray(32)); } catch { throw new PresError('UNWRAP_FAILED', entry.recipient_id); }
}
export const newDek = () => randomBytes(32);
