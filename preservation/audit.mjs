// Append-only, hash-chained access audit log. No clinical content; actors/targets are salted hashes, never plaintext identifiers.
import { PresError, hmacHex, sha256, canonical, iso } from './util.mjs';

export const AUDIT_ACTIONS = new Set(['session_open', 'chunk_confirmed', 'recovery_attempt', 'recovery_done', 'key_unwrap', 'deletion_requested', 'deletion_authorized', 'deletion_cancelled', 'deletion_executed', 'deletion_refused', 'logout_noop', 'legal_hold_set', 'legal_hold_cleared', 'scrub', 'storage_access', 'storage_refused', 'freeze', 'unfreeze', 'anchor_published', 'anchor_mismatch', 'key_wrap', 'key_rewrap', 'key_revoke', 'key_destroy', 'export_made', 'export_refused', 'share_refresh', 'poison_quarantined']);
const META_KEYS = new Set(['seq', 'count', 'remote', 'reason_code', 'level', 'recipient', 'op', 'gen']);
const TOKEN = /^[a-z0-9_.:-]{1,48}$/;

export class AuditLog {
  constructor({ salt, clock, forbid = [] }) {
    if (typeof salt !== 'string' || salt.length < 16) throw new PresError('AUDIT_SALT_REQUIRED');
    this.salt = salt; this.clock = clock; this.forbid = forbid.filter((x) => typeof x === 'string' && x.length >= 3); this.entries = [];
  }
  hashId(kind, v) { return hmacHex(this.salt, kind, v).slice(0, 32); }
  append({ actor, action, target = null, outcome = 'ok', meta = {} }) {
    if (!AUDIT_ACTIONS.has(action)) throw new PresError('AUDIT_BAD_ACTION', action);
    if (!['ok', 'refused', 'error'].includes(outcome)) throw new PresError('AUDIT_BAD_OUTCOME');
    for (const [k, v] of Object.entries(meta)) {
      if (!META_KEYS.has(k)) throw new PresError('AUDIT_META_KEY_FORBIDDEN', k);
      if (!(Number.isInteger(v) || (typeof v === 'string' && TOKEN.test(v)))) throw new PresError('AUDIT_META_VALUE_FORBIDDEN', k);
    }
    const prev = this.entries.length ? this.entries[this.entries.length - 1].hash : '0'.repeat(64);
    const e = { i: this.entries.length, ts: iso(this.clock.now()), prev, actor_h: this.hashId('actor', actor), action, target_h: target === null ? null : this.hashId('target', target), outcome, meta };
    const ser = canonical(e); for (const f of this.forbid) if (ser.includes(f)) throw new PresError('AUDIT_PLAINTEXT_IDENTIFIER');
    e.hash = sha256(ser); this.entries.push(e); return e;
  }
  verify() { return AuditLog.verify(this.entries); }
  static verify(entries) {
    let prev = '0'.repeat(64);
    for (let i = 0; i < entries.length; i++) {
      const { hash, ...rest } = entries[i];
      if (rest.i !== i) return { ok: false, at: i, code: 'REORDERED_OR_MISSING' };
      if (rest.prev !== prev) return { ok: false, at: i, code: 'CHAIN_BROKEN' };
      if (sha256(canonical(rest)) !== hash) return { ok: false, at: i, code: 'TAMPERED' };
      prev = hash;
    }
    return { ok: true, length: entries.length };
  }
  /** Chain check PLUS external anchor (witness head): detects wholesale tail truncation/replacement that the chain alone cannot. */
  static verifyAnchored(entries, anchor) {
    const v = AuditLog.verify(entries); if (!v.ok) return v;
    if (!anchor) return { ...v, anchored: false };
    if (entries.length <= anchor.index) return { ok: false, code: 'TRUNCATED_BEFORE_ANCHOR', at: entries.length };
    if (entries[anchor.index].hash !== anchor.hash) return { ok: false, code: 'REPLACED_BEFORE_ANCHOR', at: anchor.index };
    return { ...v, anchored: true };
  }
  head() { return this.entries.length ? { index: this.entries.length - 1, hash: this.entries[this.entries.length - 1].hash } : null; }
}
