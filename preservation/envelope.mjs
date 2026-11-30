// Envelope + custody model. Per-session AES-256-GCM data key (DEK). Chunk AAD binds owner|encounter|session|seq.
// DEK is wrapped for SEVERAL independent recipients: KMS-like fakes from different "providers" and an offline owner
// recovery recipient (X25519 ECIES whose private key exists only as Shamir shares). Provider of ciphertext never holds a key;
// custodian never holds ciphertext. Object keys use an opaque handle, never raw identifiers.
import { randomBytes, createHmac, createCipheriv, createDecipheriv, generateKeyPairSync, createPrivateKey, createPublicKey, diffieHellman, hkdfSync } from 'node:crypto';
import { PresError, assertId, hmacHex, b64, unb64, canonical } from './util.mjs';
import { split, combineShares } from './shamir.mjs';

const MAGIC = Buffer.from('NXP1');
export const sessionHandle = (handleSalt, { owner, encounter, session }) => { assertId('owner', owner); assertId('encounter', encounter); assertId('session', session); return hmacHex(handleSalt, 'session', owner, encounter, session); };
export const newSessionKey = () => randomBytes(32);
export const chunkAad = ({ owner, encounter, session }, seq) => { assertId('owner', owner); assertId('encounter', encounter); assertId('session', session); if (!Number.isInteger(seq) || seq < 0) throw new PresError('BAD_SEQ'); return Buffer.from(`nexa-pres-aad-v1|${owner}|${encounter}|${session}|${seq}`); };

export function gcmSeal(key, aad, pt, iv = randomBytes(12)) { const c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(aad); const ct = Buffer.concat([c.update(pt), c.final()]); return Buffer.concat([iv, c.getAuthTag(), ct]); }
export function gcmOpen(key, aad, blob) {
  if (blob.length < 28) throw new PresError('CIPHERTEXT_TRUNCATED');
  try { const d = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12)); d.setAAD(aad); d.setAuthTag(blob.subarray(12, 28)); return Buffer.concat([d.update(blob.subarray(28)), d.final()]); }
  catch { throw new PresError('AUTH_FAILED'); }
}

/** Chunk object = 'NXP1' | iv | tag | ct. IV is synthetic (HMAC of key, AAD and plaintext digest): re-sealing the same (seq, plaintext) yields identical bytes
 *  (idempotent retries / duplicate delivery), while a different plaintext for the same seq gets a different IV (no nonce reuse). */
export const sealChunk = (dek, ctx, seq, plaintext) => {
  const aad = chunkAad(ctx, seq), pt = Buffer.from(plaintext);
  const iv = createHmac('sha256', dek).update('nexa-pres-siv-v1').update(aad).update(createHmac('sha256', dek).update(pt).digest()).digest().subarray(0, 12);
  return Buffer.concat([MAGIC, gcmSeal(dek, aad, pt, iv)]);
};
export function openChunk(dek, ctx, seq, obj) {
  if (obj.length < 32 || !obj.subarray(0, 4).equals(MAGIC)) throw new PresError('BAD_MAGIC');
  return gcmOpen(dek, chunkAad(ctx, seq), obj.subarray(4));
}
export const sealCtx = (dek, handle, ctx) => b64(gcmSeal(dek, Buffer.from(`nexa-pres-ctx-v1|${handle}`), Buffer.from(canonical({ owner: ctx.owner, encounter: ctx.encounter, session: ctx.session }))));
export const openCtx = (dek, handle, s) => JSON.parse(gcmOpen(dek, Buffer.from(`nexa-pres-ctx-v1|${handle}`), unb64(s)).toString());

/** KMS-like custodian fake. Holds a master key (never exported) and sees only DEKs/wrapped DEKs. */
export class KmsLikeRecipient {
  #master;
  constructor({ id, provider }) { this.id = assertId('recipient', id); this.provider = provider; this.#master = randomBytes(32); this.available = true; this.calls = { wrap: 0, unwrap: 0 }; this.seen = []; }
  #aad(handle) { return Buffer.from(`kms|${this.id}|${handle}`); }
  wrap(dek, handle) { if (!this.available) throw new PresError('CUSTODIAN_UNAVAILABLE', this.id); this.calls.wrap++; const w = b64(gcmSeal(this.#master, this.#aad(handle), dek)); this.seen.push(w); return { recipient_id: this.id, kind: 'kms', provider: this.provider, wrapped: w }; }
  unwrap(entry, handle) { if (!this.available) throw new PresError('CUSTODIAN_UNAVAILABLE', this.id); this.calls.unwrap++; return gcmOpen(this.#master, this.#aad(handle), unb64(entry.wrapped)); }
  /** Everything this custodian could ever disclose (for the segregation test): it has wrapped keys, never chunk objects. */
  custodianView() { return [...this.seen]; }
}

const X_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex'), X_SPKI = Buffer.from('302a300506032b656e032100', 'hex');
export const privFromRaw = (raw) => createPrivateKey({ key: Buffer.concat([X_PKCS8, raw]), format: 'der', type: 'pkcs8' });
export const pubFromRaw = (raw) => createPublicKey({ key: Buffer.concat([X_SPKI, raw]), format: 'der', type: 'spki' });
export const rawPub = (pub) => pub.export({ format: 'der', type: 'spki' }).subarray(-32);
export const kdf = (shared, handle) => Buffer.from(hkdfSync('sha256', shared, Buffer.from(handle), Buffer.from('nexa-pres-ecies-v1'), 32));

/** Offline owner recovery recipient: public part wraps (online), private key exists ONLY as k-of-n Shamir shares. */
export function createOwnerRecovery({ id = 'owner-recovery', k = 2, n = 3, rand } = {}) {
  assertId('recipient', id);
  const kp = generateKeyPairSync('x25519');
  const priv = Buffer.from(kp.privateKey.export({ format: 'jwk' }).d, 'base64url'), pub = rawPub(kp.publicKey);
  const shares = split(priv, k, n, rand);
  priv.fill(0);
  const publicRecipient = {
    id, provider: 'owner-offline', kind: 'owner-shamir', k, n,
    wrap(dek, handle) {
      const eph = generateKeyPairSync('x25519'), shared = diffieHellman({ privateKey: eph.privateKey, publicKey: pubFromRaw(pub) });
      return { recipient_id: id, kind: 'owner-shamir', provider: 'owner-offline', wrapped: b64(Buffer.concat([rawPub(eph.publicKey), gcmSeal(kdf(shared, handle), Buffer.from(`ecies|${id}|${handle}`), dek)])) };
    },
  };
  return { publicRecipient, shares: shares.map((s) => `nxs1.${s.k}.${s.x}.${b64(s.y)}.${s.check}`), publicKeyB64: b64(pub) };
}
/** Offline unwrap recipient built from >=k shares (strings). Throws on insufficient/wrong shares. */
export function ownerRecipientFromShares(id, shareStrings) {
  const priv = combineShares(shareStrings);
  const key = privFromRaw(priv);
  return {
    id, provider: 'owner-offline', kind: 'owner-shamir',
    unwrap(entry, handle) {
      const w = unb64(entry.wrapped), shared = diffieHellman({ privateKey: key, publicKey: pubFromRaw(w.subarray(0, 32)) });
      return gcmOpen(kdf(shared, handle), Buffer.from(`ecies|${id}|${handle}`), w.subarray(32));
    },
  };
}

/** Keyring: >=2 recipients from >=2 distinct providers, otherwise the custody is a single point of failure. */
export function buildKeyring(dek, handle, recipients, { minProviders = 2 } = {}) {
  const provs = new Set(recipients.map((r) => r.provider));
  if (recipients.length < 2 || provs.size < minProviders) throw new PresError('CUSTODY_NOT_REDUNDANT', `need >=${minProviders} independent providers`);
  if (new Set(recipients.map((r) => r.id)).size !== recipients.length) throw new PresError('DUPLICATE_RECIPIENT');
  return recipients.map((r) => r.wrap(dek, handle));
}
/** Try every non-revoked keyring entry against the available unwrap-capable recipients. */
export function unwrapKeyring(keyring, handle, available, { revoked = new Set() } = {}) {
  const reasons = {};
  for (const e of keyring) {
    if (revoked.has(e.recipient_id)) { reasons[e.recipient_id] = 'REVOKED'; continue; }
    const r = available.find((a) => a.id === e.recipient_id);
    if (!r) { reasons[e.recipient_id] = 'NOT_PRESENTED'; continue; }
    try { return { dek: r.unwrap(e, handle), recipient_id: e.recipient_id }; } catch (err) { reasons[e.recipient_id] = err.code ?? 'ERROR'; }
  }
  throw Object.assign(new PresError('KEY_UNRECOVERABLE', JSON.stringify(reasons)), { reasons });
}
