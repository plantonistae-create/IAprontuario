// Producer-side session: owns the DEK, encrypts chunks, hands encrypted objects to the Replicator.
// NOTE (honest limit): the DEK must be persisted by the host app inside its local encrypted vault to survive a device crash; `exportKey()` is that hook.
import { randomBytes } from 'node:crypto';
import { sha256, PresError, assertId } from './util.mjs';
import { newSessionKey, sealChunk, sealCtx, buildKeyring, sessionHandle } from './envelope.mjs';
import { initBody } from './manifest.mjs';

export class PreservationSession {
  #dek;
  constructor({ ids, handleSalt, dek, replicator, handle }) {
    this.ids = ids; this.handleSalt = handleSalt; this.#dek = dek; this.replicator = replicator; this.handle = handle; this.seen = new Map();
  }
  static handleFor(handleSalt, ids) { return sessionHandle(handleSalt, ids); }
  /** New session (or idempotent re-open after a crash when the vault-persisted `dek` is passed): generate DEK, wrap for all recipients (>=2 independent providers), write init record. */
  static async open({ ids, handleSalt, recipients, keyring: prebuilt = null, replicator, signer, dek = newSessionKey() }) {
    const handle = sessionHandle(handleSalt, ids);
    if (replicator.handle !== handle) throw new PresError('HANDLE_MISMATCH');
    const keyring = prebuilt ?? buildKeyring(dek, handle, recipients); // `keyring` lets the S8.0 custody service supply async/ECIES custodian entries
    await replicator.begin(initBody({ pub: signer.pub, keyring, ctx_enc: sealCtx(dek, handle, ids) }));
    return new PreservationSession({ ids, handleSalt, dek, replicator, handle });
  }
  /** Resume after a crash with the DEK restored from the local vault. */
  static resume({ ids, handleSalt, dek, replicator }) { return new PreservationSession({ ids, handleSalt, dek, replicator, handle: sessionHandle(handleSalt, ids) }); }
  exportKey() { return Buffer.from(this.#dek); }

  async addChunk(seq, plaintext) {
    const pd = sha256(plaintext), prior = this.seen.get(seq);
    if (prior) { if (prior === pd) return { duplicate: true, seq }; throw new PresError('CHUNK_CONFLICT', `seq ${seq}`); }
    const r = await this.replicator.submit(seq, sealChunk(this.#dek, this.ids, seq, plaintext)); // ciphertext is not re-created for duplicates once recorded
    this.seen.set(seq, pd); return r;
  }
  seal(expected) { return this.replicator.seal(expected); }
}

/** Collision-proof session ids for several devices of one owner: device id + 64 random bits. Two devices can never address the same manifest/chunk keys by accident. */
export const newSessionId = (deviceId, rand = randomBytes) => `${assertId('device', deviceId)}-${Buffer.from(rand(8)).toString('hex')}`;
