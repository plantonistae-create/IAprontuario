// Deduplication: exact (raw text digest) and normalized near-duplicate (word-shingle Jaccard). Pure and deterministic.
import { normalizeText, sha256 } from '../lib/util.mjs';

/** Set of hashed k-word shingles over normalized text (short texts fall back to a single shingle). */
export function shingles(text, k = 3) {
  const w = normalizeText(text).split(' ').filter(Boolean), out = new Set();
  if (!w.length) return out;
  if (w.length <= k) { out.add(sha256(w.join(' ')).slice(0, 12)); return out; }
  for (let i = 0; i + k <= w.length; i++) out.add(sha256(w.slice(i, i + k).join(' ')).slice(0, 12));
  return out;
}
export function jaccard(a, b) {
  if (!a.size && !b.size) return 1;
  let inter = 0; for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * @param {{record_id:string,text:string}[]} records
 * @returns {{kept:object[], exact:{record_id:string,duplicate_of:string}[], clusters:string[][], pairs:[string,string][]}}
 * Exact duplicates (identical raw text): the lexicographically smallest record_id is kept, others reported. Near-duplicates are NOT dropped: they are clustered so the splitter keeps them together.
 */
export function dedupe(records, { threshold = 0.8, shingleSize = 3 } = {}) {
  const sorted = [...records].sort((a, b) => (a.record_id < b.record_id ? -1 : 1));
  const byDigest = new Map(), exact = [], kept = [];
  for (const r of sorted) {
    const d = sha256(r.text);
    if (byDigest.has(d)) exact.push({ record_id: r.record_id, duplicate_of: byDigest.get(d) }); else { byDigest.set(d, r.record_id); kept.push(r); }
  }
  const sh = kept.map((r) => shingles(r.text, shingleSize)), parent = kept.map((_, i) => i), pairs = [];
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) {
    if (normalizeText(kept[i].text) === normalizeText(kept[j].text) || jaccard(sh[i], sh[j]) >= threshold) { pairs.push([kept[i].record_id, kept[j].record_id]); parent[find(j)] = find(i); }
  }
  const groups = new Map();
  kept.forEach((r, i) => { const root = find(i); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(r.record_id); });
  return { kept, exact, clusters: [...groups.values()].filter((g) => g.length > 1), pairs };
}
