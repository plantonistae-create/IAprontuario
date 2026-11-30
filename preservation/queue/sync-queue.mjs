// Persistent, crash-safe, at-least-once work queue (handlers MUST be idempotent: the replicator's puts are). State lives only in the FramedJournal.
// Events: enq{id,kind,ref} try{id,at} fail{id,attempts,nextAt,code} ok{id} poison{id,code} requeue{id}. A crash between a handler's success and its `ok` event re-runs it (hence idempotent).
// Retry policy: only transient codes are retried, with exponential backoff capped at capMs and JITTER drawn from the injected seeded Rng; bounded by maxAttempts;
// permanent codes (conflict, forbidden, bad input, immutable refusal) and exhausted retries go to POISON quarantine immediately: the item stops consuming retries, is audited, and
// only an explicit requeue() (a human decision) brings it back. Nothing is ever dropped silently.
import { PresError, iso } from '../util.mjs';

export const TRANSIENT = new Set(['PROVIDER_UNAVAILABLE', 'RATE_LIMITED', 'TIMEOUT', 'PARTIAL_WRITE', 'READBACK_MISMATCH', 'NOT_READY']);

/** attempt is 1-based. Delay lies in [d*(1-jitter), d] where d = min(cap, base*2^(attempt-1)); deterministic for a seeded rng. */
export function backoffDelay(attempt, { baseMs = 500, capMs = 60_000, jitter = 0.5 } = {}, rng) {
  const d = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt - 1)); return Math.max(1, Math.round(d * (1 - jitter * rng.next())));
}

export class SyncQueue {
  constructor({ journal, clock, rng, audit = null, policy = {} }) {
    this.journal = journal; this.clock = clock; this.rng = rng; this.audit = audit; this.policy = { maxAttempts: 8, baseMs: 500, capMs: 60_000, jitter: 0.5, ...policy };
    this.items = new Map(); this.counters = { retried: 0, poisoned: 0, done: 0, reRun: 0 }; this.#replay();
  }
  #replay() { for (const l of this.journal.readAll()) this.#apply(JSON.parse(l)); }
  #apply(e) {
    const it = this.items.get(e.id);
    switch (e.t) {
      case 'enq': if (!it) this.items.set(e.id, { id: e.id, kind: e.kind, ref: e.ref, state: 'pending', attempts: e.attempts ?? 0, nextAt: e.nextAt ?? 0, code: null, tried: false }); break;
      case 'try': if (it) it.tried = true; break;
      case 'fail': if (it) { it.attempts = e.attempts; it.nextAt = e.nextAt; it.code = e.code; it.tried = false; } break;
      case 'ok': if (it) it.state = 'done'; break;
      case 'poison': if (it) { it.state = 'poison'; it.code = e.code; } break;
      case 'requeue': if (it) { it.state = 'pending'; it.attempts = 0; it.nextAt = 0; it.code = null; } break;
      default: throw new PresError('QUEUE_JOURNAL_UNKNOWN_EVENT', e.t);
    }
  }
  #log(e) { this.#apply(e); this.journal.append(JSON.stringify(e)); }
  enqueue({ id, kind, ref }) { if (this.items.has(id)) return false; this.#log({ t: 'enq', id, kind, ref }); return true; }
  get(id) { return this.items.get(id) ?? null; }
  list(state) { return [...this.items.values()].filter((i) => !state || i.state === state); }
  nextWake() { const p = this.list('pending'); return p.length ? Math.min(...p.map((i) => i.nextAt)) : Infinity; }
  /** One pass over due items (stable order). handlers: {kind: async (item)=>void}. */
  async runDue(handlers) {
    const now = this.clock.now(); let ran = 0;
    for (const it of [...this.items.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
      if (it.state !== 'pending' || it.nextAt > now) continue;
      const h = handlers[it.kind]; if (!h) { this.#poison(it, 'NO_HANDLER'); continue; }
      if (it.tried) this.counters.reRun++; // a previous run died between try and ok/fail
      this.#log({ t: 'try', id: it.id, at: now }); ran++;
      try { await h(it); this.#log({ t: 'ok', id: it.id }); this.counters.done++; }
      catch (e) {
        if (e.code === 'CRASH') throw e;
        const code = e.code ?? 'ERROR', attempts = it.attempts + 1;
        if (!TRANSIENT.has(code)) { this.#poison(it, code); continue; }
        if (attempts >= this.policy.maxAttempts) { this.#poison(it, `${code}_EXHAUSTED`.slice(0, 40)); continue; }
        this.counters.retried++; this.#log({ t: 'fail', id: it.id, attempts, nextAt: this.clock.now() + backoffDelay(attempts, this.policy, this.rng), code });
      }
    }
    return ran;
  }
  #poison(it, code) { this.counters.poisoned++; this.#log({ t: 'poison', id: it.id, code }); this.audit?.append({ actor: 'queue', action: 'poison_quarantined', target: it.id, outcome: 'refused', meta: { reason_code: code.toLowerCase().replace(/[^a-z0-9_.:-]/g, '_').slice(0, 48) } }); }
  requeue(id, { who }) { const it = this.items.get(id); if (!it || it.state !== 'poison') throw new PresError('NOT_POISONED'); if (!who) throw new PresError('REQUEUE_NEEDS_PRINCIPAL'); this.#log({ t: 'requeue', id }); }
  /** Run until nothing is pending or deadline; advances the injected clock to the next wake. */
  async drain(handlers, { maxMs = 3_600_000 } = {}) {
    const t0 = this.clock.now();
    for (let g = 0; g < 100000; g++) {
      await this.runDue(handlers); const w = this.nextWake(); if (w === Infinity) return { done: true, elapsedMs: this.clock.now() - t0 };
      if (w - t0 > maxMs) return { done: false, reason: 'deadline', elapsedMs: this.clock.now() - t0 };
      if (w > this.clock.now()) this.clock.advance(w - this.clock.now());
    }
    throw new PresError('DRAIN_RUNAWAY');
  }
  /** Rewrite the journal as a minimal snapshot (done items kept as id-only tombstones so re-enqueue stays idempotent unless dropDone). */
  compact({ dropDone = false } = {}) {
    const lines = [];
    for (const it of this.items.values()) {
      if (it.state === 'done' && dropDone) continue;
      lines.push(JSON.stringify({ t: 'enq', id: it.id, kind: it.kind, ref: it.ref, attempts: it.attempts, nextAt: it.nextAt }));
      if (it.state === 'done') lines.push(JSON.stringify({ t: 'ok', id: it.id })); else if (it.state === 'poison') lines.push(JSON.stringify({ t: 'poison', id: it.id, code: it.code }));
    }
    this.journal.compact(lines); if (dropDone) for (const [id, it] of [...this.items]) if (it.state === 'done') this.items.delete(id);
  }
  summary() { const s = { pending: 0, done: 0, poison: 0 }; for (const i of this.items.values()) s[i.state]++; return s; }
}
export { iso };
