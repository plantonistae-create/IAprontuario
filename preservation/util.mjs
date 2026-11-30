// NEXA S7.9 preservation lab: shared helpers. Offline only. Built-ins only.
import { createHash, createHmac } from 'node:crypto';

export class PresError extends Error {
  constructor(code, detail) { super(detail ? `${code}: ${detail}` : code); this.name = 'PresError'; this.code = code; }
}
export class CrashError extends Error { constructor(point) { super(`CRASH@${point}`); this.name = 'CrashError'; this.code = 'CRASH'; this.point = point; } }

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const hmacHex = (salt, ...parts) => createHmac('sha256', salt).update(parts.join('\u0000')).digest('hex');
export const b64 = (b) => Buffer.from(b).toString('base64');
export const unb64 = (s) => Buffer.from(s, 'base64');
export const pad = (n, w = 8) => String(n).padStart(w, '0');

/** Deterministic JSON: sorted keys, no whitespace. */
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;
export const assertId = (name, v) => { if (typeof v !== 'string' || !ID_RE.test(v)) throw new PresError('BAD_ID', name); return v; };

/** Seeded PRNG (mulberry32 over an FNV-1a hash of the seed string). */
export class Rng {
  constructor(seed) {
    let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    this.s = h >>> 0; this.seed = String(seed);
  }
  next() { let t = (this.s += 0x6d2b79f5) >>> 0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  int(lo, hi) { return lo + Math.floor(this.next() * (hi - lo + 1)); }
  chance(p) { return this.next() < p; }
  fork(label) { return new Rng(`${this.seed}/${label}`); }
  shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = this.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  bytes(n) { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = this.int(0, 255); return b; }
}

/** Deterministic injected clock (ms). Never reads the wall clock. */
export class FakeClock {
  constructor(start = 1_800_000_000_000) { this.t = start; }
  now() { return this.t; }
  advance(ms) { if (ms > 0) this.t += ms; return this.t; }
}
export const iso = (ms) => new Date(ms).toISOString();
