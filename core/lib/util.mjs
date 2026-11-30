// NEXA Core shared utilities. Pure, deterministic, Node built-ins only. SYNTHETIC-ONLY infrastructure.
import { createHash } from 'node:crypto';

export class CoreError extends Error {
  /** @param {string} code @param {string} [message] @param {object} [details] */
  constructor(code, message = code, details = undefined) { super(message); this.name = 'CoreError'; this.code = code; if (details !== undefined) this.details = details; }
}

/** @param {string|Uint8Array} data @returns {string} hex sha256 */
export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** Stable JSON: object keys sorted recursively. @param {unknown} v @returns {string} */
export function canonicalize(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonicalize).join(',') + ']';
  return '{' + Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonicalize(v[k])).join(',') + '}';
}
export const digestOf = (v) => sha256(canonicalize(v));

export function deepFreeze(v) {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v)) deepFreeze(v[k]); }
  return v;
}
export const deepClone = (v) => structuredClone(v);

/** Deterministic PRNG (mulberry32). @param {number} seed @returns {() => number} in [0,1) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const seedFromString = (s) => parseInt(sha256(String(s)).slice(0, 8), 16) >>> 0;

/** Uniform [0,1) derived from a salted hash; used for split assignment. */
export const hashUnit = (...parts) => parseInt(sha256(parts.join('|')).slice(0, 13), 16) / 2 ** 52;

/** Lowercase, accent-stripped, punctuation-light normalization used for matching and dedup. */
export function normalizeText(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9%,\/\s]+/g, ' ').replace(/,(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
}

export const isIso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2}))?$/.test(v) && Number.isFinite(Date.parse(v));

export const toJsonl = (rows) => rows.map((r) => canonicalize(r)).join('\n') + (rows.length ? '\n' : '');
export function parseJsonl(text) {
  const rows = [];
  text.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    try { rows.push(JSON.parse(line)); } catch { throw new CoreError('JSONL_PARSE_ERROR', `invalid JSON at line ${i + 1}`, { line: i + 1 }); }
  });
  return rows;
}
export const UNREPORTED = new Set(['', 'unreported', 'unknown', 'null', 'undefined', 'n/a', 'none']);
