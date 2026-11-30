// Ransomware / deletion protection, client side (defence in depth: a COMPROMISED client can bypass this wrapper and talk to the transport directly,
// which is why the server-side controls (versioning, object lock, no delete-version permission, MFA-delete, sentinel freeze) are the real barrier).
//  * ProtectedProvider: immutable-by-default writes (overwrite refused unless the inner store keeps versions AND policy says 'versioned'),
//    delete only with the retention guard, sliding-window detection of mass delete / mass overwrite / repeated unauthorized attempts, FREEZE mode
//    (all writes and deletes refused, reads still allowed), unfreeze needs two different principals and a cooldown.
//  * AnchorWitness: simulated independent third party that countersigns the manifest head (index, hash). Monotonic: it will not accept a lower index
//    or a different hash at an index it already anchored, so a rolled-back or forked chain is detectable even if BOTH storage providers are rewritten.
import { generateKeyPairSync, createPublicKey, sign as edSign, verify as edVerify } from 'node:crypto';
import { PresError, sha256, canonical, b64, unb64, iso } from '../util.mjs';
import { assertDeleteGuard } from '../providers.mjs';

export class ProtectedProvider {
  #events = []; #pendingUnfreeze = null;
  /** @param {object} inner provider  @param {{clock:object, audit?:object, overwrite?:'refuse'|'versioned', window?:{ms:number,maxDeletes:number,maxOverwrites:number,maxRefused:number}, unfreezeCooldownMs?:number, onFreeze?:Function}} o */
  constructor(inner, o) {
    this.inner = inner; this.name = inner.name; this.clock = o.clock; this.audit = o.audit ?? null; this.overwrite = o.overwrite ?? 'refuse';
    this.window = { ms: 60_000, maxDeletes: 20, maxOverwrites: 10, maxRefused: 15, ...(o.window ?? {}) }; this.unfreezeCooldownMs = o.unfreezeCooldownMs ?? 3_600_000; this.onFreeze = o.onFreeze ?? null;
    this.frozen = null; this.capabilities = Object.freeze({ ...(inner.capabilities ?? {}), immutable: true });
    if (this.overwrite === 'versioned' && !inner.capabilities?.versioning) throw new PresError('BAD_CONFIG', "overwrite:'versioned' needs a provider that keeps versions");
  }
  #note(kind) {
    const t = this.clock.now(); this.#events.push({ t, kind }); const from = t - this.window.ms; while (this.#events.length && this.#events[0].t < from) this.#events.shift();
    const n = (k) => this.#events.filter((e) => e.kind === k).length;
    const hit = n('delete') > this.window.maxDeletes ? 'mass_delete' : n('overwrite') > this.window.maxOverwrites ? 'mass_overwrite' : n('refused') > this.window.maxRefused ? 'repeated_unauthorized' : null;
    if (hit && !this.frozen) this.freeze(hit);
  }
  freeze(reason) { if (this.frozen) return; this.frozen = { reason, at: this.clock.now() }; this.audit?.append({ actor: 'sentinel', action: 'freeze', outcome: 'ok', meta: { reason_code: reason } }); this.onFreeze?.(reason); }
  /** Two-person unfreeze: requester and approver must differ and the cooldown must have elapsed since the freeze. */
  requestUnfreeze(who) { if (!this.frozen) throw new PresError('NOT_FROZEN'); this.#pendingUnfreeze = { who, at: this.clock.now() }; }
  approveUnfreeze(who) {
    if (!this.frozen) throw new PresError('NOT_FROZEN'); const p = this.#pendingUnfreeze;
    if (!p) throw new PresError('UNFREEZE_NOT_REQUESTED'); if (p.who === who) throw new PresError('SECOND_AUTHORIZATION_REQUIRED');
    if (this.clock.now() < this.frozen.at + this.unfreezeCooldownMs) throw new PresError('COOLDOWN_NOT_ELAPSED');
    this.frozen = null; this.#pendingUnfreeze = null; this.#events.length = 0; this.audit?.append({ actor: who, action: 'unfreeze' });
  }
  #writable(key) { if (this.frozen) { this.audit?.append({ actor: 'app', action: 'storage_refused', outcome: 'refused', meta: { reason_code: 'frozen', op: 'write' } }); throw new PresError('STORE_FROZEN', this.frozen.reason); } void key; }
  async put(key, bytes, { overwrite = false } = {}) {
    this.#writable(key);
    if (overwrite && this.overwrite !== 'versioned') { this.#note('overwrite'); this.audit?.append({ actor: 'app', action: 'storage_refused', outcome: 'refused', meta: { reason_code: 'overwrite', op: 'put' } }); throw new PresError('IMMUTABLE_OVERWRITE_REFUSED', key); }
    try { return await this.inner.put(key, bytes, { overwrite }); } catch (e) { if (e.code === 'EXISTS_DIFFERENT') this.#note('overwrite'); throw e; }
  }
  get(key) { return this.inner.get(key); } head(key) { return this.inner.head(key); } list(prefix) { return this.inner.list(prefix); }
  async delete(key, guard) {
    try { assertDeleteGuard(guard); } catch (e) { this.#note('refused'); this.audit?.append({ actor: 'app', action: 'storage_refused', outcome: 'refused', meta: { reason_code: 'no_guard', op: 'delete' } }); throw e; }
    this.#writable(key); this.#note('delete'); return this.inner.delete(key, guard);
  }
  stats() { return { frozen: !!this.frozen, reason: this.frozen?.reason ?? null, recent: this.#events.length }; }
}

/** Independent witness of manifest heads. Signs receipts; refuses rollback and fork. Its own log is append-only and hash-chained. */
export class AnchorWitness {
  #priv; #latest = new Map();
  constructor({ clock, name = 'witness-3' }) { const kp = generateKeyPairSync('ed25519'); this.#priv = kp.privateKey; this.pub = b64(kp.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)); this.name = name; this.clock = clock; this.log = []; }
  publish({ handle, index, hash }) {
    if (!Number.isInteger(index) || index < 0 || !/^[0-9a-f]{64}$/.test(hash)) throw new PresError('ANCHOR_BAD_INPUT');
    const cur = this.#latest.get(handle);
    if (cur) {
      if (index < cur.index) throw new PresError('ANCHOR_ROLLBACK', `witness already holds index ${cur.index}`);
      if (index === cur.index && hash !== cur.hash) throw new PresError('ANCHOR_FORK', `index ${index} already anchored with a different hash`);
    }
    const prev = this.log.length ? this.log[this.log.length - 1].entry_hash : '0'.repeat(64), body = { handle, index, hash, ts: iso(this.clock.now()), prev };
    const entry_hash = sha256(canonical(body)), receipt = { ...body, entry_hash, witness: this.name, sig: b64(edSign(null, Buffer.from(entry_hash, 'hex'), this.#priv)) };
    this.log.push(receipt); this.#latest.set(handle, { index, hash }); return receipt;
  }
  /** Shape accepted by verifyManifest({anchor}). */
  anchorFor(handle) { return this.#latest.get(handle) ?? null; }
  static verifyReceipt(r, witnessPub) {
    const { sig, entry_hash, witness, ...body } = r; if (sha256(canonical(body)) !== entry_hash) return false;
    try { return edVerify(null, Buffer.from(entry_hash, 'hex'), createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), unb64(witnessPub)]), format: 'der', type: 'spki' }), unb64(sig)); } catch { return false; }
  }
  static verifyLog(log) { let prev = '0'.repeat(64); for (const r of log) { const { sig, entry_hash, witness, ...body } = r; if (body.prev !== prev || sha256(canonical(body)) !== entry_hash) return false; prev = entry_hash; } return true; }
}
/** Convenience: anchor the head of a verified manifest chain. */
export const anchorHead = (witness, handle, records) => { const h = records[records.length - 1]; return witness.publish({ handle, index: h.index, hash: h.hash }); };
