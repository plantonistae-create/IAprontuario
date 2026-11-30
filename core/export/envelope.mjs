// S6.2 signed export envelope (LAB implementation, ephemeral test keys only): Ed25519 over a versioned, domain-separated canonical encoding.
// Envelope claims (docs S6.2 item 3): issuer, key_id, audience, environment, schema_version, owner_id, encounter_id, count, head, snapshot_digest, issued_at, expires_at, nonce.
// Verification is fail-closed and trusts ONLY public keys pinned out-of-band by SPKI sha256; it never trusts `valid:true`, client-supplied keys or an unaccompanied digest.
// No key is ever written to disk or exported in PEM from here; real signing keys/custody are explicitly out of scope (S6.2 blocks).
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { sha256, CoreError } from '../lib/util.mjs';
import { verifyChain, snapshotDigest } from './chain.mjs';

export const ENVELOPE_PROTOCOL = 'nexa-core-s62-export-envelope-v1';
export const ENVELOPE_FIELDS = ['issuer', 'key_id', 'audience', 'environment', 'schema_version', 'owner_id', 'encounter_id', 'count', 'head', 'snapshot_digest', 'issued_at', 'expires_at', 'nonce'];
export const ENVIRONMENTS = ['synthetic-lab', 'staging', 'production'];
export const MAX_TTL_MS = 15 * 60 * 1000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const canonicalBytes = (claims) => Buffer.from(JSON.stringify([ENVELOPE_PROTOCOL, ...ENVELOPE_FIELDS.map((k) => claims[k])]), 'utf8');
export const spkiSha256 = (publicKey) => sha256(publicKey.export({ format: 'der', type: 'spki' }));
const validClock = (now) => { if (!Number.isSafeInteger(now) || now <= 0) throw new CoreError('ENV_CLOCK_INVALID'); };

/** Ephemeral signer: the private key lives only in this closure. @param {{issuer:string}} cfg */
export function createEphemeralSigner({ issuer = 'nexa-core-ephemeral-lab-issuer' } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const keyId = `lab-${spkiSha256(publicKey).slice(0, 16)}`;
  return Object.freeze({
    issuer, keyId, publicKey, spki_sha256: spkiSha256(publicKey),
    /** Refuses to sign an invalid chain; binds scope, head, count and snapshot digest. */
    issue({ chain, attestation, ownerId, encounterId, audience, environment = 'synthetic-lab', nonce, now = Date.now(), ttlMs = MAX_TTL_MS }) {
      validClock(now);
      if (!ENVIRONMENTS.includes(environment)) throw new CoreError('ENV_ENVIRONMENT_INVALID');
      if (!(ttlMs > 0 && ttlMs <= MAX_TTL_MS)) throw new CoreError('ENV_TTL_INVALID');
      if (typeof audience !== 'string' || audience.length < 3 || typeof nonce !== 'string' || nonce.length < 8) throw new CoreError('ENV_SCOPE_INVALID');
      const v = verifyChain(chain, attestation, ownerId, encounterId);
      if (!v.ok) throw new CoreError('ENV_CHAIN_INVALID', v.reasons.join(','), { reasons: v.reasons });
      const claims = { issuer, key_id: keyId, audience, environment, schema_version: ENVELOPE_PROTOCOL, owner_id: ownerId.toLowerCase(), encounter_id: encounterId.toLowerCase(), count: v.count, head: v.head, snapshot_digest: snapshotDigest(chain, ownerId, encounterId),
        issued_at: new Date(now).toISOString(), expires_at: new Date(now + ttlMs).toISOString(), nonce };
      return Object.freeze({ claims: Object.freeze(claims), signature: sign(null, canonicalBytes(claims), privateKey).toString('base64url') });
    },
  });
}

/** Single-use nonce registry (replay protection). Entries expire with the envelope. */
export function createNonceStore() {
  const seen = new Map();
  return { has: (n) => seen.has(n), consume(nonce, expiresMs, now) { for (const [k, e] of seen) if (e <= now) seen.delete(k); if (seen.has(nonce)) return false; seen.set(nonce, expiresMs); return true; }, size: () => seen.size };
}

/** Trust store: public keys pinned by (key_id, SPKI sha256) obtained out-of-band; revocation is sticky. */
export function createTrustStore() {
  const keys = new Map(), revoked = new Set();
  return Object.freeze({
    /** @param publicKey KeyObject @param {string} pinnedSpkiSha256 hash obtained out-of-band: mismatch => refused */
    pin({ keyId, publicKey, pinnedSpkiSha256, issuer }) {
      if (publicKey?.type !== 'public' || publicKey.asymmetricKeyType !== 'ed25519') throw new CoreError('ENV_KEY_TYPE');
      if (!HEX64.test(pinnedSpkiSha256 ?? '') || spkiSha256(publicKey) !== pinnedSpkiSha256) throw new CoreError('ENV_KEY_PIN_MISMATCH');
      if (revoked.has(keyId)) throw new CoreError('ENV_KEY_REVOKED');
      keys.set(keyId, { publicKey, pinned: pinnedSpkiSha256, issuer });
      return keyId;
    },
    revoke(keyId) { revoked.add(keyId); keys.delete(keyId); },
    isRevoked: (keyId) => revoked.has(keyId),
    get: (keyId) => keys.get(keyId) ?? null,
  });
}

const fail = (code, extra) => ({ ok: false, reasons: [code], ...extra });
/**
 * @param {{claims:object, signature:string}} envelope
 * @param {{trust:ReturnType<typeof createTrustStore>, nonces:ReturnType<typeof createNonceStore>, expected:{issuer:string,audience:string,environment:string, owner_id?:string, encounter_id?:string}, snapshot?:{chain:object[], attestation:object, ownerId:string, encounterId:string}, now?:number, consume?:boolean}} ctx
 * @returns {{ok:boolean, reasons:string[], claims?:object}} fail-closed; first failure wins
 */
export function verifyEnvelope(envelope, { trust, nonces, expected, snapshot, now = Date.now(), consume = true }) {
  try { validClock(now); } catch { return fail('ENV_CLOCK_INVALID'); }
  const { claims, signature } = envelope ?? {};
  if (!claims || typeof claims !== 'object' || Object.keys(claims).length !== ENVELOPE_FIELDS.length || !ENVELOPE_FIELDS.every((k) => Object.hasOwn(claims, k))) return fail('ENV_SCHEMA');
  if (typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return fail('ENV_SCHEMA');
  if (claims.schema_version !== ENVELOPE_PROTOCOL) return fail('ENV_SCHEMA_VERSION');
  if (!UUID.test(claims.owner_id) || !UUID.test(claims.encounter_id) || !HEX64.test(claims.head) || !HEX64.test(claims.snapshot_digest) || !Number.isSafeInteger(claims.count) || claims.count < 1 || typeof claims.nonce !== 'string' || claims.nonce.length < 8) return fail('ENV_SCHEMA');
  if (!ENVIRONMENTS.includes(claims.environment)) return fail('ENV_ENVIRONMENT');
  const rec = trust.get(claims.key_id);
  if (trust.isRevoked(claims.key_id)) return fail('ENV_KEY_REVOKED');
  if (!rec) return fail('ENV_UNTRUSTED_KEY');
  if (spkiSha256(rec.publicKey) !== rec.pinned) return fail('ENV_KEY_PIN_MISMATCH');
  if (rec.issuer && rec.issuer !== claims.issuer) return fail('ENV_ISSUER');
  const bytes = Buffer.from(signature, 'base64url');
  if (bytes.toString('base64url') !== signature || !verify(null, canonicalBytes(claims), rec.publicKey, bytes)) return fail('ENV_BAD_SIGNATURE');
  // signature is authentic from here on: now check scope against what THIS verifier expects (never against what the envelope says about itself)
  if (claims.issuer !== expected.issuer) return fail('ENV_ISSUER');
  if (claims.audience !== expected.audience) return fail('ENV_AUDIENCE');
  if (claims.environment !== expected.environment) return fail('ENV_ENVIRONMENT');
  if ((expected.owner_id && claims.owner_id !== expected.owner_id.toLowerCase()) || (expected.encounter_id && claims.encounter_id !== expected.encounter_id.toLowerCase())) return fail('ENV_SCOPE_MISMATCH');
  const issued = Date.parse(claims.issued_at), expires = Date.parse(claims.expires_at);
  if (!Number.isFinite(issued) || !Number.isFinite(expires) || new Date(issued).toISOString() !== claims.issued_at || new Date(expires).toISOString() !== claims.expires_at || expires <= issued || expires - issued > MAX_TTL_MS) return fail('ENV_TTL_INVALID');
  if (issued > now) return fail('ENV_NOT_YET_VALID');
  if (expires <= now) return fail('ENV_EXPIRED');
  if (!snapshot) return fail('ENV_SNAPSHOT_REQUIRED');
  const v = verifyChain(snapshot.chain, snapshot.attestation, snapshot.ownerId, snapshot.encounterId);
  if (!v.ok) return { ok: false, reasons: ['ENV_CHAIN_INVALID', ...v.reasons] };
  if (snapshot.ownerId.toLowerCase() !== claims.owner_id || snapshot.encounterId.toLowerCase() !== claims.encounter_id) return fail('ENV_SCOPE_MISMATCH');
  if (v.head !== claims.head || v.count !== claims.count || snapshotDigest(snapshot.chain, snapshot.ownerId, snapshot.encounterId) !== claims.snapshot_digest) return fail('ENV_SNAPSHOT_MISMATCH');
  if (consume && !nonces.consume(claims.nonce, expires, now)) return fail('ENV_REPLAY');
  return { ok: true, reasons: [], claims };
}
