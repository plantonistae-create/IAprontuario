// Segregated key custody on the DEVICE side: builds/reads/rotates keyrings across independent custodians + the offline owner recipient,
// recovers sessions on a fresh device, verifies remote copies cryptographically, and re-encrypts when a DEK itself must change.
// Per-session DEKs exist in plaintext only inside device-side functions here; custodians see public keys / ephemeral public keys / opaque handles only.
import { generateKeyPairSync, diffieHellman } from 'node:crypto';
import { PresError, b64, unb64, sha256 } from '../util.mjs';
import { gcmSeal, gcmOpen, kdf, pubFromRaw, privFromRaw, rawPub, openChunk, sealCtx, newSessionKey, sessionHandle } from '../envelope.mjs';
import { dealVss, combineVss, encodeVssShare, decodeVssShare } from '../shamir-vss.mjs';
import { wrapForCustodian, unwrapFromCustodian, assertCustodian } from './custodian.mjs';
import { readManifest, verifyManifest } from '../manifest.mjs';
import { recoverSession } from '../recovery.mjs';
import { chunkKey } from '../replicator.mjs';
import { PreservationSession } from '../session.mjs';

// ---------- owner recovery recipient with VERIFIABLE shares ----------
export function createOwnerVss({ id = 'owner-recovery', k = 3, n = 5 } = {}) {
  const kp = generateKeyPairSync('x25519'), priv = Buffer.from(kp.privateKey.export({ format: 'jwk' }).d, 'base64url'), pub = rawPub(kp.publicKey);
  const deal = dealVss(priv, k, n); priv.fill(0);
  const publicRecipient = { id, provider: 'owner-offline', kind: 'owner-shamir', k, n,
    wrap(dek, handle) { const eph = generateKeyPairSync('x25519'), shared = diffieHellman({ privateKey: eph.privateKey, publicKey: pubFromRaw(pub) }); return { recipient_id: id, kind: 'owner-shamir', provider: 'owner-offline', wrapped: b64(Buffer.concat([rawPub(eph.publicKey), gcmSeal(kdf(shared, handle), Buffer.from(`ecies|${id}|${handle}`), dek)])) }; } };
  return { publicRecipient, shares: deal.shares.map((s) => encodeVssShare(s, k)), commitments: deal.commitments, gen: 0, k, n };
}
/** Offline unwrap recipient from share strings. With `commitments`, shares are verified individually (bad ones named/excluded). */
export function ownerRecipientFromVss(id, shareStrings, commitments) {
  if (!Array.isArray(commitments) || !commitments.length) throw new PresError('COMMITMENTS_REQUIRED', 'verifiable shares must be checked against the public commitments');
  const sh = shareStrings.map(decodeVssShare), k = sh[0]?.k; if (!sh.length) throw new PresError('SHAMIR_INSUFFICIENT');
  const priv = combineVss(sh, k, commitments), key = privFromRaw(priv); priv.fill(0);
  return { id, provider: 'owner-offline', kind: 'owner-shamir', unwrap(entry, handle) { const w = unb64(entry.wrapped), shared = diffieHellman({ privateKey: key, publicKey: pubFromRaw(w.subarray(0, 32)) }); return gcmOpen(kdf(shared, handle), Buffer.from(`ecies|${id}|${handle}`), w.subarray(32)); } };
}

// ---------- keyring ----------
/** Needs >=minCustodianProviders distinct custodian providers AND the owner recipient: no single vendor/account can be the only way back. */
export function buildKeyringCustody({ dek, handle, custodians, owner, minCustodianProviders = 2 }) {
  custodians.forEach(assertCustodian);
  if (new Set(custodians.map((c) => c.provider)).size < minCustodianProviders) throw new PresError('CUSTODY_NOT_REDUNDANT', `need >=${minCustodianProviders} independent custodian providers`);
  if (new Set(custodians.map((c) => c.id)).size !== custodians.length) throw new PresError('DUPLICATE_RECIPIENT');
  if (!owner) throw new PresError('CUSTODY_NO_OWNER_RECOVERY');
  return [...custodians.map((c) => wrapForCustodian(c, dek, handle)), owner.wrap(dek, handle)];
}
/** keyrings: array of keyrings (newest first). Tries each non-revoked entry; reports precisely why each failed. */
export function unwrapKeyringCustody({ keyrings, handle, custodians = [], owner = null, principal, revoked = new Set() }) {
  const reasons = {};
  for (const e of keyrings.flat()) {
    const tag = `${e.recipient_id}${e.key_version ? `@${e.key_version}` : ''}`;
    if (revoked.has(e.recipient_id)) { reasons[tag] = 'REVOKED'; continue; }
    try {
      if (e.kind === 'custodian-ecies') { const c = custodians.find((x) => x.id === e.recipient_id); if (!c) { reasons[tag] = 'NOT_PRESENTED'; continue; } return { dek: unwrapFromCustodian(c, e, handle, principal), recipient_id: e.recipient_id }; }
      if (e.kind === 'owner-shamir') { if (!owner || owner.id !== e.recipient_id) { reasons[tag] = 'NOT_PRESENTED'; continue; } return { dek: owner.unwrap(e, handle), recipient_id: e.recipient_id }; }
      reasons[tag] = 'UNKNOWN_KIND';
    } catch (err) { reasons[tag] = err.code ?? 'ERROR'; }
  }
  throw Object.assign(new PresError('KEY_UNRECOVERABLE', JSON.stringify(reasons)), { reasons });
}

/** Key ROTATION without touching data: rotate custodian key versions (or swap custodians), re-wrap the DEK, append a signed 'rewrap' record. */
export async function rotateKeys({ replicator, handle, dek, custodians, owner, rotate = true, principal = 'ops', exclude = [] }) {
  if (rotate) for (const c of custodians) c.rotate({ principal });
  const keyring = buildKeyringCustody({ dek, handle, custodians: custodians.filter((c) => !exclude.includes(c.id)), owner });
  await replicator.appendMeta('rewrap', { keyring, reason_code: rotate ? 'rotation' : 'rewrap' });
  return keyring;
}
/** REVOCATION: stop future custodian calls for this session handle and record it in the signed manifest (recovery then skips that recipient). */
export async function revokeRecipient({ replicator, custodian, handle, reasonCode = 'revoked' }) { custodian.revokeHandle(handle); await replicator.revoke(custodian.id, reasonCode); }

// ---------- recovery on a fresh device ----------
/** Gathers manifests from every reachable provider, unwraps the DEK through ANY custodian/owner path, then runs the standard recovery. */
export async function recoverWithCustody({ providers, handle, custodians = [], owner = null, principal, pinnedFingerprint = null, anchor = null }) {
  let best = null;
  for (const p of Object.values(providers)) { try { const v = verifyManifest(await readManifest(p, handle), { handle, pinnedFingerprint }); if (v.init && (!best || v.prefix.length > best.prefix.length)) best = v; } catch { /* provider lost */ } }
  if (!best) return recoverSession({ providers, handle, recipients: [], pinnedFingerprint, anchor });
  let recipients = [];
  try { const r = unwrapKeyringCustody({ keyrings: [...best.keyrings].reverse(), handle, custodians, owner, principal, revoked: best.revoked }); recipients = [{ id: r.recipient_id, unwrap: () => r.dek }]; }
  catch (e) { const out = await recoverSession({ providers, handle, recipients: [], pinnedFingerprint, anchor }); out.report.key = { status: 'UNRECOVERABLE', reasons: e.reasons ?? { error: e.code } }; return out; }
  return recoverSession({ providers, handle, recipients, pinnedFingerprint, anchor });
}

// ---------- cryptographic readback ----------
/** Beyond digest equality: fetch every chunk the provider's own manifest lists, compare digest AND authenticate/decrypt with the AAD-bound DEK. Plaintext is discarded. */
export async function cryptoReadback({ provider, handle, dek, ids }) {
  const v = verifyManifest(await readManifest(provider, handle), { handle }), out = { manifest_ok: v.ok, checked: 0, ok: [], missing: [], digest_mismatch: [], decrypt_failed: [] };
  for (const [seq, m] of [...v.chunks].sort((a, b) => a[0] - b[0])) {
    out.checked++; const obj = await provider.get(chunkKey(handle, seq));
    if (!obj) { out.missing.push(seq); continue; }
    if (sha256(obj) !== m.digest) { out.digest_mismatch.push(seq); continue; }
    try { openChunk(dek, ids, seq, obj).fill(0); out.ok.push(seq); } catch { out.decrypt_failed.push(seq); }
  }
  out.all_ok = out.manifest_ok && out.ok.length === out.checked && out.checked > 0; return out;
}

// ---------- full re-encryption (the DEK itself must change) ----------
/**
 * Re-encrypts a recovered session into a NEW generation: new DEK, new session id (=> new opaque handle; AAD binds the session id so old and new ciphertexts
 * cannot be swapped), fresh manifest, fresh keyring. The old generation is NOT deleted here: deletion goes only through the retention module.
 * `open` builds the new generation's replicator+signer (caller owns providers/journal). Returns the new session and stats.
 */
export async function reencryptSession({ recovered, oldIds, newSessionId, handleSalt, custodians, owner, open }) {
  if (!recovered.report.complete) throw new PresError('REENCRYPT_SOURCE_INCOMPLETE', 'refusing to re-encrypt a session that is not fully recovered');
  const ids = { ...oldIds, session: newSessionId }, handle = sessionHandle(handleSalt, ids), dek = newSessionKey();
  const { replicator, signer } = await open({ ids, handle });
  const session = await PreservationSession.open({ ids, handleSalt, keyring: buildKeyringCustody({ dek, handle, custodians, owner }), replicator, signer, dek });
  const seqs = [...recovered.data.keys()].sort((a, b) => a - b); for (const s of seqs) await session.addChunk(s, recovered.data.get(s)); await session.seal(seqs.length);
  return { session, replicator, signer, ids, handle, dek, chunks: seqs.length };
}
export { sealCtx };
