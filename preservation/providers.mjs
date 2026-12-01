// Storage-provider interface + fakes. Interface (all async):
//   put(key, bytes, {overwrite=false}) -> {key,size,sha256,existed}   idempotent: same bytes on existing key = ok; different bytes = EXISTS_DIFFERENT unless overwrite
//   get(key) -> Buffer|null ; head(key) -> {size,sha256}|null ; list(prefix) -> string[] (sorted)
//   delete(key, guard) -> bool   REFUSES unless guard was issued by the retention module (issueDeleteGuard)
// Fakes: MemoryProvider, FsProvider (tmpdir), FaultyProvider (seeded faults wrapper). No network anywhere.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, renameSync, unlinkSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { PresError, sha256 } from './util.mjs';

const issued = new WeakSet();
/** Only the retention module should call this (after tombstone + grace + second authorization). */
export function issueDeleteGuard(info) { const g = Object.freeze({ kind: 'deletion-authorization', ...info }); issued.add(g); return g; }
export const assertDeleteGuard = (g) => { if (!g || !issued.has(g)) throw new PresError('DELETE_NOT_AUTHORIZED', 'delete requires a guard issued by the retention module'); };
export const KEY_RE = /^[A-Za-z0-9._\/-]{1,300}$/;
export const checkKey = (k) => { if (typeof k !== 'string' || !KEY_RE.test(k) || k.includes('..') || k.startsWith('/')) throw new PresError('BAD_KEY', String(k).slice(0, 40)); };
const toBuf = (b) => { if (!(b instanceof Uint8Array)) throw new PresError('BAD_BYTES'); return Buffer.from(b); };

export class MemoryProvider {
  constructor(name = 'mem') { this.name = name; this._raw = new Map(); this.stats = { put: 0, get: 0, head: 0, list: 0, delete: 0 }; }
  async put(key, bytes, { overwrite = false } = {}) {
    checkKey(key); const b = toBuf(bytes); this.stats.put++;
    const cur = this._raw.get(key);
    if (cur) { if (cur.equals(b)) return { key, size: b.length, sha256: sha256(b), existed: true }; if (!overwrite) throw new PresError('EXISTS_DIFFERENT', key); }
    this._raw.set(key, Buffer.from(b)); return { key, size: b.length, sha256: sha256(b), existed: !!cur };
  }
  async get(key) { checkKey(key); this.stats.get++; const v = this._raw.get(key); return v ? Buffer.from(v) : null; }
  async head(key) { checkKey(key); this.stats.head++; const v = this._raw.get(key); return v ? { size: v.length, sha256: sha256(v) } : null; }
  async list(prefix = '') { this.stats.list++; return [...this._raw.keys()].filter((k) => k.startsWith(prefix)).sort(); }
  async delete(key, guard) { assertDeleteGuard(guard); checkKey(key); this.stats.delete++; return this._raw.delete(key); }
}

export class FsProvider {
  constructor(name, dir) { this.name = name; this.dir = dir; mkdirSync(dir, { recursive: true }); this.stats = { put: 0, get: 0, head: 0, list: 0, delete: 0 }; }
  #p(key) { checkKey(key); return join(this.dir, key); }
  async put(key, bytes, { overwrite = false } = {}) {
    const p = this.#p(key), b = toBuf(bytes); this.stats.put++;
    const existed = existsSync(p);
    if (existed) { const cur = readFileSync(p); if (cur.equals(b)) return { key, size: b.length, sha256: sha256(b), existed: true }; if (!overwrite) throw new PresError('EXISTS_DIFFERENT', key); }
    mkdirSync(dirname(p), { recursive: true });
    const tmp = `${p}.tmp-${process.pid}`; writeFileSync(tmp, b); renameSync(tmp, p);
    return { key, size: b.length, sha256: sha256(b), existed };
  }
  async get(key) { const p = this.#p(key); this.stats.get++; return existsSync(p) ? readFileSync(p) : null; }
  async head(key) { const v = await this.get(key); this.stats.get--; this.stats.head++; return v ? { size: v.length, sha256: sha256(v) } : null; }
  async list(prefix = '') {
    this.stats.list++; const out = [];
    const walk = (rel) => { const d = join(this.dir, rel); if (!existsSync(d)) return; for (const e of readdirSync(d)) { const r = rel ? `${rel}/${e}` : e; if (statSync(join(this.dir, r)).isDirectory()) walk(r); else if (!e.includes('.tmp-') && r.startsWith(prefix)) out.push(r); } };
    walk(''); return out.sort();
  }
  async delete(key, guard) { assertDeleteGuard(guard); const p = this.#p(key); this.stats.delete++; if (!existsSync(p)) return false; unlinkSync(p); return true; }
}

/**
 * Fault-injection wrapper. All randomness comes from the injected seeded Rng; all time from the injected FakeClock.
 * opts: outages:[{from,to}] (clock ms, [from,to)), latencyMs:[min,max], pPartialWrite, pCorruptRead, pRateLimit,
 *       consistencyDelayMs (new keys invisible to get/head/list for that long), corruptOnWrite (stores damaged bytes, reports success).
 */
export class FaultyProvider {
  constructor(inner, { clock, rng, outages = [], latencyMs = [0, 0], pPartialWrite = 0, pCorruptRead = 0, pRateLimit = 0, consistencyDelayMs = 0, corruptOnWrite = false } = {}) {
    Object.assign(this, { inner, clock, rng, outages: [...outages], latencyMs, pPartialWrite, pCorruptRead, pRateLimit, consistencyDelayMs, corruptOnWrite });
    this.name = inner.name; this.forcedDown = false; this.visibleAt = new Map(); this.faults = { outage: 0, rate: 0, partial: 0, corruptRead: 0, hidden: 0, corruptWrite: 0 };
  }
  setDown(v) { this.forcedDown = !!v; }
  addOutage(from, to) { this.outages.push({ from, to }); }
  isDown() { const t = this.clock.now(); return this.forcedDown || this.outages.some((o) => t >= o.from && t < o.to); }
  #pre() {
    const [lo, hi] = this.latencyMs; if (hi > 0) this.clock.advance(this.rng.int(lo, hi));
    if (this.isDown()) { this.faults.outage++; throw new PresError('PROVIDER_UNAVAILABLE', this.name); }
    if (this.pRateLimit && this.rng.chance(this.pRateLimit)) { this.faults.rate++; throw new PresError('RATE_LIMITED', this.name); }
  }
  #hidden(key) { const v = this.visibleAt.get(key); if (v !== undefined && this.clock.now() < v) { this.faults.hidden++; return true; } return false; }
  async put(key, bytes, o = {}) {
    if (!(bytes instanceof Uint8Array)) throw new PresError('BAD_BYTES'); // found by the S8.0 contract suite: the wrapper used to coerce strings
    this.#pre(); const b = Buffer.from(bytes);
    const known = this.visibleAt.has(key) || (await this.inner.head(key));
    if (this.corruptOnWrite) { const c = Buffer.from(b); c[c.length >> 1] ^= 0xff; this.faults.corruptWrite++; const r = await this.inner.put(key, c, { overwrite: true }); if (!known && this.consistencyDelayMs) this.visibleAt.set(key, this.clock.now() + this.consistencyDelayMs); return r; }
    if (this.pPartialWrite && this.rng.chance(this.pPartialWrite) && b.length > 1) { this.faults.partial++; await this.inner.put(key, b.subarray(0, Math.max(1, b.length >> 1)), { overwrite: true }); throw new PresError('PARTIAL_WRITE', key); }
    const r = await this.inner.put(key, b, o);
    if (!known && this.consistencyDelayMs) this.visibleAt.set(key, this.clock.now() + this.consistencyDelayMs);
    return r;
  }
  async get(key) {
    this.#pre(); if (this.#hidden(key)) return null;
    const v = await this.inner.get(key);
    if (v && this.pCorruptRead && this.rng.chance(this.pCorruptRead)) { this.faults.corruptRead++; const c = Buffer.from(v); c[this.rng.int(0, c.length - 1)] ^= 0x01; return c; }
    return v;
  }
  async head(key) { this.#pre(); if (this.#hidden(key)) return null; return this.inner.head(key); }
  async list(prefix = '') { this.#pre(); return (await this.inner.list(prefix)).filter((k) => !this.#hidden(k)); }
  async delete(key, guard) { this.#pre(); return this.inner.delete(key, guard); }
}
