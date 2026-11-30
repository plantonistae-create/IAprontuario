// Replicator: local-durable first, then PRIMARY and independent SECONDARY remote, each with mandatory READBACK (re-read + digest compare).
// Persistent append-only journal (JSON lines) survives "process crash" (re-instantiation) with no duplicates and no loss.
// Chunk status: 'pending' | 'preserved' (local + >=1 remote verified, manifest prefix on that remote) | 'redundant' (>=2 remotes) | 'lost' (local gone before any remote copy).
import { appendFileSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { PresError, sha256, pad, canonical, CrashError } from './util.mjs';
import { makeRecord, GENESIS, manifestKey, encodeRecord } from './manifest.mjs';

export const chunkKey = (handle, seq) => `c/${handle}/${pad(seq)}`;
export const REMOTES = ['primary', 'secondary'];
const REMOTE_WIDE = new Set(['PROVIDER_UNAVAILABLE', 'RATE_LIMITED', 'TIMEOUT']);

export class Replicator {
  /**
   * @param {{handle:string, local:object, remotes:{primary:object,secondary:object}, signer:object, clock:object, rng:object, journalPath?:string,
   *   policy?:{preservedMinRemotes:number, redundantMinRemotes:number}, backoff?:{baseMs:number,capMs:number,jitter:number}, hook?:(name:string)=>void|Promise<void>, onConfirm?:Function}} o
   */
  constructor(o) {
    Object.assign(this, { handle: o.handle, local: o.local, remotes: o.remotes, signer: o.signer, clock: o.clock, rng: o.rng, journalPath: o.journalPath ?? null, journal: o.journal ?? null, hookFn: o.hook ?? null, onConfirm: o.onConfirm ?? null });
    this.policy = { preservedMinRemotes: 1, redundantMinRemotes: 2, ...(o.policy ?? {}) };
    this.backoff = { baseMs: 500, capMs: 60_000, jitter: 0.25, ...(o.backoff ?? {}) };
    this.records = []; this.order = []; this.chunks = new Map(); this.mpushed = { primary: 0, secondary: 0 }; this.confirmed = new Map(); this.sealed = false;
    this.rb = { primary: { attempts: 0, nextAt: 0 }, secondary: { attempts: 0, nextAt: 0 } }; this.cb = new Map();
    this.counters = { retries: 0, readbackMismatch: 0, overwrites: 0, repairs: 0, tornJournalLines: 0 };
    this.mem = []; this.lock = Promise.resolve(); this.wake = Infinity;
    this.#replay();
  }

  // ---------- journal ----------
  #replay() {
    let lines = this.mem;
    if (this.journal) { lines = this.journal.readAll(); this.counters.tornJournalLines += this.journal.tornRepaired ?? 0; }
    else    if (this.journalPath && existsSync(this.journalPath)) {
      const txt = readFileSync(this.journalPath, 'utf8'), parts = txt.split('\n'), last = parts.pop(); // last = text after final \n (torn tail if non-empty)
      lines = parts; if (last) { this.counters.tornJournalLines++; writeFileSync(this.journalPath, parts.length ? `${parts.join('\n')}\n` : ''); }
    }
    for (const l of lines) { if (!l) continue; let ev; try { ev = JSON.parse(l); } catch { throw new PresError('JOURNAL_CORRUPT'); } this.#apply(ev); }
  }
  #log(ev) { this.#apply(ev); const line = JSON.stringify(ev); if (this.journal) this.journal.append(line); else if (this.journalPath) appendFileSync(this.journalPath, `${line}\n`); else this.mem.push(line); }
  #apply(ev) {
    switch (ev.t) {
      case 'rec': this.records.push(ev.rec); if (ev.rec.type === 'seal') this.sealed = true; if (ev.rec.type === 'chunk') { const c = { seq: ev.rec.body.seq, digest: ev.rec.body.digest, size: ev.rec.body.size, mindex: ev.rec.index, localOk: true, lost: false, r: { primary: false, secondary: false } }; this.chunks.set(c.seq, c); this.order.push(c); } break;
      case 'cv': { const c = this.chunks.get(ev.seq); if (c) c.r[ev.r] = true; break; }
      case 'cx': { const c = this.chunks.get(ev.seq); if (c) c.r[ev.r] = false; break; }
      case 'mp': this.mpushed[ev.r] = ev.n; break;
      case 'lost': { const c = this.chunks.get(ev.seq); if (c) c.lost = true; break; }
      case 'conf': this.confirmed.set(ev.seq, ev.level); break;
      default: throw new PresError('JOURNAL_CORRUPT', ev.t);
    }
  }
  /** Journal compaction: replace the event history by the minimal snapshot that replays to the same state (needs an injected FramedJournal). */
  compactJournal() {
    if (!this.journal?.compact) throw new PresError('NO_COMPACTABLE_JOURNAL');
    const lines = this.records.map((rec) => JSON.stringify({ t: 'rec', rec }));
    for (const c of this.order) { for (const R of REMOTES) if (c.r[R]) lines.push(JSON.stringify({ t: 'cv', r: R, seq: c.seq })); if (c.lost) lines.push(JSON.stringify({ t: 'lost', seq: c.seq })); }
    for (const R of REMOTES) if (this.mpushed[R]) lines.push(JSON.stringify({ t: 'mp', r: R, n: this.mpushed[R] }));
    for (const [seq, level] of this.confirmed) lines.push(JSON.stringify({ t: 'conf', seq, level }));
    this.journal.compact(lines); return lines.length;
  }
  async #hook(name) { if (this.hookFn) await this.hookFn(name); }
  #serial(fn) { const p = this.lock.then(fn, fn); this.lock = p.catch(() => {}); return p; }

  // ---------- producer API ----------
  /** Create the init record (index 0). Idempotent. */
  begin(body) {
    return this.#serial(async () => {
      if (this.records.length) return this.records[0];
      const rec = makeRecord(this.signer, { handle: this.handle, index: 0, prev: GENESIS, type: 'init', body, ts: this.clock.now() });
      await this.#hook('begin:signed'); this.#log({ t: 'rec', rec }); await this.#hook('begin:journaled'); return rec;
    });
  }
  /** Accept an already-encrypted chunk object. Idempotent for identical bytes; conflicting bytes for a seen seq are refused. */
  submit(seq, obj) {
    return this.#serial(async () => {
      if (!this.records.length) throw new PresError('NOT_BEGUN');
      if (!Number.isInteger(seq) || seq < 0) throw new PresError('BAD_SEQ');
      const digest = sha256(obj), have = this.chunks.get(seq);
      if (have) { if (have.digest === digest) return { duplicate: true, seq }; throw new PresError('CHUNK_CONFLICT', `seq ${seq}`); }
      if (this.sealed) throw new PresError('SEALED');
      await this.#hook('submit:start');
      await this.local.put(chunkKey(this.handle, seq), obj, { overwrite: true });
      const back = await this.local.get(chunkKey(this.handle, seq));
      if (!back || sha256(back) !== digest) throw new PresError('LOCAL_VERIFY_FAILED', `seq ${seq}`);
      await this.#hook('submit:local_durable');
      const last = this.records[this.records.length - 1];
      const rec = makeRecord(this.signer, { handle: this.handle, index: this.records.length, prev: last.hash, type: 'chunk', body: { seq, digest, size: obj.length }, ts: this.clock.now() });
      await this.#hook('submit:signed'); this.#log({ t: 'rec', rec }); await this.#hook('submit:journaled');
      return { duplicate: false, seq };
    });
  }
  seal(expected) {
    return this.#serial(async () => {
      if (this.sealed) return;
      for (let s = 0; s < expected; s++) if (!this.chunks.has(s)) throw new PresError('SEAL_INCOMPLETE', `missing seq ${s}`);
      if (this.chunks.size !== expected) throw new PresError('SEAL_INCOMPLETE', 'extra chunks');
      await this.#appendMeta('seal', { expected_chunks: expected });
    });
  }
  /** Append a signed meta record (rewrap after key rotation, etc.). Allowed after seal only for types the verifier permits. */
  appendMeta(type, body) { return this.#serial(() => this.#appendMeta(type, body)); }
  revoke(recipientId, reasonCode = 'revoked') { return this.#serial(() => this.#appendMeta('revoke', { recipient_id: recipientId, reason_code: reasonCode })); }
  async #appendMeta(type, body) {
    const last = this.records[this.records.length - 1];
    const rec = makeRecord(this.signer, { handle: this.handle, index: this.records.length, prev: last.hash, type, body, ts: this.clock.now() });
    await this.#hook(`${type}:signed`); this.#log({ t: 'rec', rec });
  }

  // ---------- replication ----------
  #fail(scope, e, remoteName) {
    const b = scope === 'remote' ? this.rb[remoteName] : (this.cb.get(scope) ?? { attempts: 0, nextAt: 0 });
    b.attempts++; this.counters.retries++;
    const d = Math.min(this.backoff.capMs, this.backoff.baseMs * 2 ** (b.attempts - 1)), jit = 1 + this.rng.next() * this.backoff.jitter;
    b.nextAt = this.clock.now() + Math.round(d * jit); this.wake = Math.min(this.wake, b.nextAt);
    if (scope !== 'remote') this.cb.set(scope, b);
  }
  #blocked(b) { if (b.nextAt > this.clock.now()) { this.wake = Math.min(this.wake, b.nextAt); return true; } return false; }

  async #putVerified(R, key, bytes, digest) {
    const prov = this.remotes[R];
    await this.#hook(`${R}:put:before`);
    try { await prov.put(key, bytes); }
    catch (e) { if (e.code === 'EXISTS_DIFFERENT') { this.counters.overwrites++; await prov.put(key, bytes, { overwrite: true }); } else throw e; }
    await this.#hook(`${R}:put:after`);
    const back = await prov.get(key);
    if (!back || sha256(back) !== digest) { this.counters.readbackMismatch++; throw new PresError('READBACK_MISMATCH', `${R}:${key}`); }
    await this.#hook(`${R}:read:after`);
  }
  async #source(c) {
    const k = chunkKey(this.handle, c.seq);
    try { const b = await this.local.get(k); if (b && sha256(b) === c.digest) return b; } catch { /* local trouble: fall through */ }
    for (const R of REMOTES) if (c.r[R]) { try { const b = await this.remotes[R].get(k); if (b && sha256(b) === c.digest) { this.counters.repairs++; return b; } } catch { /* try next */ } }
    return null;
  }
  #level(c) {
    const n = REMOTES.filter((R) => c.r[R] && this.mpushed[R] > c.mindex).length;
    return n >= this.policy.redundantMinRemotes ? 'redundant' : n >= this.policy.preservedMinRemotes ? 'preserved' : null;
  }
  #needsConfirm(c) { const lv = this.#level(c), prev = this.confirmed.get(c.seq); return !!lv && prev !== lv && prev !== 'redundant'; }
  async #checkConfirm(c) {
    if (!this.#needsConfirm(c)) return; const lv = this.#level(c);
    const ev = { seq: c.seq, level: lv, localVerified: c.localOk, remotes: REMOTES.filter((R) => c.r[R] && this.mpushed[R] > c.mindex) };
    this.#log({ t: 'conf', seq: c.seq, level: lv });
    if (this.onConfirm) await this.onConfirm(ev);
  }

  /** One pass over both remotes. Never throws on provider faults; CrashError (test hook) propagates. */
  step() {
    return this.#serial(async () => {
      this.wake = Infinity;
      for (const R of REMOTES) {
        if (this.#blocked(this.rb[R])) continue;
        try {
          // 1. manifest prefix, strictly in order, each record read back
          while (this.mpushed[R] < this.records.length) {
            const rec = this.records[this.mpushed[R]], bytes = encodeRecord(rec);
            await this.#putVerified(R, manifestKey(this.handle, rec.index), bytes, sha256(bytes));
            this.#log({ t: 'mp', r: R, n: rec.index + 1 }); this.rb[R].attempts = 0;
            await this.#hook(`${R}:manifest:logged`);
          }
          // 2. chunks
          for (const c of this.order) {
            if (c.r[R] || c.lost) { if (this.#needsConfirm(c)) await this.#checkConfirm(c); continue; }
            const cs = `${R}:c${c.seq}`, b = this.cb.get(cs); if (b && this.#blocked(b)) continue;
            const src = await this.#source(c);
            if (!src) { if (!REMOTES.some((x) => c.r[x])) { c.localOk = false; this.#log({ t: 'lost', seq: c.seq }); } continue; }
            try { await this.#putVerified(R, chunkKey(this.handle, c.seq), src, c.digest); }
            catch (e) { if (e instanceof CrashError || REMOTE_WIDE.has(e.code)) throw e; this.#fail(cs, e, R); continue; }
            this.#log({ t: 'cv', r: R, seq: c.seq }); this.cb.delete(cs); this.rb[R].attempts = 0;
            await this.#hook(`${R}:chunk:logged`); await this.#checkConfirm(c);
          }
          for (const c of this.order) if (this.#needsConfirm(c)) await this.#checkConfirm(c);
        } catch (e) {
          if (e instanceof CrashError) throw e;
          if (REMOTE_WIDE.has(e.code) || e.code === 'READBACK_MISMATCH' || e.code === 'PARTIAL_WRITE') this.#fail('remote', e, R); else throw e;
        }
      }
    });
  }

  chunkStatus(seq) {
    const c = this.chunks.get(seq); if (!c) return null;
    const lv = this.#level(c);
    return { seq, status: lv ?? (c.lost ? 'lost' : 'pending'), localVerifiedAtSubmit: true, remotes: REMOTES.filter((R) => c.r[R] && this.mpushed[R] > c.mindex) };
  }
  summary() {
    const s = { total: this.chunks.size, pending: 0, preserved: 0, redundant: 0, lost: 0, sealed: this.sealed, records: this.records.length, mpushed: { ...this.mpushed }, lostSeqs: [] };
    for (const seq of this.chunks.keys()) { const st = this.chunkStatus(seq).status; s[st]++; if (st === 'lost') s.lostSeqs.push(seq); }
    return s;
  }
  isComplete() { // everything that CAN be replicated is on both remotes, manifest fully pushed
    if (REMOTES.some((R) => this.mpushed[R] < this.records.length)) return false;
    return [...this.chunks.values()].every((c) => c.lost || REMOTES.every((R) => c.r[R]));
  }

  /** Run steps, advancing the injected clock to the next retry time, until complete or maxMs of fake time elapsed. */
  async drain({ maxMs = 3_600_000 } = {}) {
    const t0 = this.clock.now();
    for (let guard = 0; guard < 100000; guard++) {
      await this.step();
      if (this.isComplete()) return { done: true, elapsedMs: this.clock.now() - t0 };
      if (this.wake === Infinity) return { done: false, elapsedMs: this.clock.now() - t0, reason: 'no-progress' };
      if (this.wake - t0 > maxMs) { this.clock.advance(maxMs - (this.clock.now() - t0)); return { done: false, elapsedMs: maxMs, reason: 'deadline' }; }
      this.clock.advance(Math.max(1, this.wake - this.clock.now()));
    }
    throw new PresError('DRAIN_RUNAWAY');
  }

  /** Re-verify remote copies (bit rot, silent deletion). Bad copies are re-queued and repaired from the other remote or local. */
  scrub() {
    return this.#serial(async () => {
      const out = { checked: 0, damaged: [], unreachable: [] };
      for (const R of REMOTES) {
        try {
          for (const c of this.chunks.values()) if (c.r[R]) {
            out.checked++; const b = await this.remotes[R].get(chunkKey(this.handle, c.seq));
            if (!b || sha256(b) !== c.digest) { out.damaged.push({ r: R, seq: c.seq }); this.#log({ t: 'cx', r: R, seq: c.seq }); }
          }
          for (let i = 0; i < this.mpushed[R]; i++) {
            const b = await this.remotes[R].get(manifestKey(this.handle, i));
            if (!b || !b.equals(encodeRecord(this.records[i]))) { out.damaged.push({ r: R, manifest: i }); this.#log({ t: 'mp', r: R, n: i }); break; }
          }
        } catch (e) { if (REMOTE_WIDE.has(e.code)) out.unreachable.push(R); else throw e; }
      }
      return out;
    });
  }
}
