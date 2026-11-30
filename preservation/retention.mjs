// Retention + deletion. Deletion is NEVER automatic and NEVER tied to logout. Two steps: tombstone (+ grace) then an explicit second
// authorization by a DIFFERENT principal; legal hold and retention window both block it. Providers additionally refuse unguarded deletes.
import { PresError, iso } from './util.mjs';
import { issueDeleteGuard } from './providers.mjs';

const DAY = 86_400_000;

export class RetentionManager {
  constructor({ clock, audit, providers, policy = {} }) {
    this.clock = clock; this.audit = audit; this.providers = providers;
    this.policy = { retainDays: 365 * 20, graceDays: 30, ...policy };
    this.sessions = new Map(); this.holds = new Set(); this.tombstones = new Map(); this.seq = 0;
  }
  /** `policy` overrides retainDays/graceDays for this session only (e.g. minors, litigation classes). */
  registerSession(handle, createdAtMs = this.clock.now(), policy = {}) { this.sessions.set(handle, { createdAtMs, policy: { ...policy } }); }
  #pol(handle, k) { return this.sessions.get(handle)?.policy?.[k] ?? this.policy[k]; }
  setLegalHold(handle, on, who) { on ? this.holds.add(handle) : this.holds.delete(handle); this.audit.append({ actor: who, action: on ? 'legal_hold_set' : 'legal_hold_cleared', target: handle }); }
  retentionEndsAt(handle) { const s = this.sessions.get(handle); if (!s) throw new PresError('UNKNOWN_SESSION'); return s.createdAtMs + this.#pol(handle, 'retainDays') * DAY; }
  #refuse(who, handle, code) { this.audit.append({ actor: who, action: 'deletion_refused', target: handle, outcome: 'refused', meta: { reason_code: code.toLowerCase() } }); throw new PresError(code); }

  requestDeletion(handle, { requester, reasonCode = 'requested' }) {
    if (this.holds.has(handle)) this.#refuse(requester, handle, 'LEGAL_HOLD');
    if (this.clock.now() < this.retentionEndsAt(handle)) this.#refuse(requester, handle, 'RETENTION_ACTIVE');
    for (const t of this.tombstones.values()) if (t.handle === handle && ['pending_grace', 'authorized'].includes(t.state)) throw new PresError('TOMBSTONE_EXISTS');
    const id = `tomb-${++this.seq}`, t = { id, handle, requester, reasonCode, state: 'pending_grace', requested_at: this.clock.now(), grace_until: this.clock.now() + this.#pol(handle, 'graceDays') * DAY, authorizer: null };
    this.tombstones.set(id, t); this.audit.append({ actor: requester, action: 'deletion_requested', target: handle, meta: { reason_code: reasonCode } });
    return { ...t, grace_until_iso: iso(t.grace_until) };
  }
  authorizeDeletion(id, { authorizer }) {
    const t = this.#get(id);
    if (t.state !== 'pending_grace') this.#refuse(authorizer, t.handle, 'BAD_TOMBSTONE_STATE');
    if (authorizer === t.requester) this.#refuse(authorizer, t.handle, 'SECOND_AUTHORIZATION_REQUIRED');
    if (this.policy.authorizers && !this.policy.authorizers.includes(authorizer)) this.#refuse(authorizer, t.handle, 'NOT_AN_AUTHORIZER_ROLE'); // optional separate role list
    if (this.clock.now() < t.grace_until) this.#refuse(authorizer, t.handle, 'GRACE_NOT_ELAPSED');
    if (this.holds.has(t.handle)) this.#refuse(authorizer, t.handle, 'LEGAL_HOLD');
    t.state = 'authorized'; t.authorizer = authorizer; t.authorized_at = this.clock.now();
    this.audit.append({ actor: authorizer, action: 'deletion_authorized', target: t.handle }); return { ...t };
  }
  cancelDeletion(id, { who }) { const t = this.#get(id); if (!['pending_grace', 'authorized'].includes(t.state)) throw new PresError('BAD_TOMBSTONE_STATE'); t.state = 'cancelled'; this.audit.append({ actor: who, action: 'deletion_cancelled', target: t.handle }); return { ...t }; }
  /** `purge`: {mfa:()=>string, bypassGovernance?:boolean} additionally removes object VERSIONS on stores that keep them (the server still refuses while object lock / legal hold / missing MFA applies). */
  async execute(id, { who, purge = null }) {
    const t = this.#get(id);
    if (t.state !== 'authorized') this.#refuse(who, t.handle, 'NOT_AUTHORIZED');
    if (this.holds.has(t.handle)) this.#refuse(who, t.handle, 'LEGAL_HOLD');
    if (this.clock.now() < this.retentionEndsAt(t.handle) || this.clock.now() < t.grace_until) this.#refuse(who, t.handle, 'RETENTION_ACTIVE');
    const guard = issueDeleteGuard({ tombstoneId: id, handle: t.handle, requester: t.requester, authorizer: t.authorizer });
    let n = 0;
    for (const p of Object.values(this.providers)) for (const prefix of [`c/${t.handle}/`, `m/${t.handle}/`]) for (const k of await p.list(prefix)) if (await p.delete(k, guard)) n++;
    if (purge) for (const p of Object.values(this.providers)) if (p.listVersions) for (const prefix of [`c/${t.handle}/`, `m/${t.handle}/`]) for (const v of await p.listVersions(prefix)) { await p.purgeVersion(v.key, v.versionId, guard, { mfa: purge.mfa?.() ?? null, bypassGovernance: !!purge.bypassGovernance }); n++; }
    t.state = 'executed'; this.audit.append({ actor: who, action: 'deletion_executed', target: t.handle, meta: { count: n } }); return { deleted: n };
  }
  /** Logout / session end / profile change must never delete preserved audio. This is the only hook the UI may call on logout. */
  onLogout(who) { this.audit.append({ actor: who, action: 'logout_noop' }); return { deleted: 0 }; }
  #get(id) { const t = this.tombstones.get(id); if (!t) throw new PresError('UNKNOWN_TOMBSTONE'); return t; }
}
