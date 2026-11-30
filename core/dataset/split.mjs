// Group-aware, salted, hash-based train/validation/test assignment. No protected group (and no near-duplicate cluster) spans two splits.
import { CoreError, hashUnit } from '../lib/util.mjs';

export const SPLITS = ['train', 'validation', 'test'];
export const DEFAULT_RATIOS = { train: 0.8, validation: 0.1, test: 0.1 };

/** Union-find over group ids; near-duplicate pairs merge their groups. Root key = smallest group id of the component (order independent). */
export function groupComponents(records, nearDupPairs = []) {
  const parent = new Map(), find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra === rb) return; if (ra < rb) parent.set(rb, ra); else parent.set(ra, rb); };
  for (const r of records) if (!parent.has(r.group_id)) parent.set(r.group_id, r.group_id);
  const groupOf = new Map(records.map((r) => [r.record_id, r.group_id]));
  for (const [a, b] of nearDupPairs) if (groupOf.has(a) && groupOf.has(b)) union(groupOf.get(a), groupOf.get(b));
  return new Map(records.map((r) => [r.record_id, find(r.group_id)]));
}

/**
 * @param {{record_id:string,group_id:string}[]} records
 * @returns {Map<string,string>} record_id -> split name
 */
export function assignSplits(records, { seed, salt, ratios = DEFAULT_RATIOS, nearDupPairs = [] }) {
  if (typeof salt !== 'string' || salt.length < 16) throw new CoreError('SPLIT_SALT_REQUIRED', 'salt must be a string of >= 16 chars');
  if (typeof seed !== 'string' || !seed) throw new CoreError('SPLIT_SEED_REQUIRED');
  const sum = SPLITS.reduce((s, k) => s + (ratios[k] ?? 0), 0);
  if (Math.abs(sum - 1) > 1e-9 || SPLITS.some((k) => !(ratios[k] >= 0))) throw new CoreError('SPLIT_RATIOS_INVALID', 'ratios must be >= 0 and sum to 1');
  const comp = groupComponents(records, nearDupPairs), out = new Map(), cache = new Map();
  const cut1 = ratios.train, cut2 = ratios.train + ratios.validation;
  for (const r of records) {
    const key = comp.get(r.record_id);
    if (!cache.has(key)) { const u = hashUnit(salt, seed, key); cache.set(key, u < cut1 ? 'train' : u < cut2 ? 'validation' : 'test'); }
    out.set(r.record_id, cache.get(key));
  }
  return out;
}

/** Leakage audit: returns offending group ids appearing in more than one split. */
export function findLeakage(rows) {
  const seen = new Map(), leaks = new Set();
  for (const { group_id, split } of rows) { if (seen.has(group_id) && seen.get(group_id) !== split) leaks.add(group_id); else seen.set(group_id, split); }
  return [...leaks].sort();
}
