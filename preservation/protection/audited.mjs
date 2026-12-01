// Access audit wrapper: every storage operation is appended to the hash-chained AuditLog with SALTED identifiers (actor, object key) and allow-listed metadata only.
// No object bytes, no plaintext keys/handles, no clinical content ever enter the log. Refusals and errors are logged too. Pair with AnchorWitness to make the log tail tamper-evident.
export class AuditedProvider {
  constructor(inner, { audit, actor }) { this.inner = inner; this.audit = audit; this.actor = actor; this.name = inner.name; this.capabilities = inner.capabilities; }
  async #do(op, key, fn, count) {
    try { const r = await fn(); this.audit.append({ actor: this.actor, action: 'storage_access', target: key, outcome: 'ok', meta: { op, ...(count === undefined ? {} : { count: count(r) }) } }); return r; }
    catch (e) { this.audit.append({ actor: this.actor, action: 'storage_refused', target: key, outcome: e.code === 'DELETE_NOT_AUTHORIZED' || /FORBIDDEN|FROZEN|IMMUTABLE/.test(e.code ?? '') ? 'refused' : 'error', meta: { op, reason_code: String(e.code ?? 'error').toLowerCase().replace(/[^a-z0-9_.:-]/g, '_').slice(0, 40) } }); throw e; }
  }
  put(key, bytes, o) { return this.#do('put', key, () => this.inner.put(key, bytes, o)); }
  get(key) { return this.#do('get', key, () => this.inner.get(key)); }
  head(key) { return this.#do('head', key, () => this.inner.head(key)); }
  list(prefix) { return this.#do('list', prefix || null, () => this.inner.list(prefix), (r) => r.length); }
  delete(key, guard) { return this.#do('delete', key, () => this.inner.delete(key, guard)); }
}
