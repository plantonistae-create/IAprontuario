// Evaluation metrics: WER/CER and token-level recall/precision for critical categories. Pure and deterministic.
import { tokenize, extractCritical, CATEGORIES } from '../lexicon/critical.mjs';
import { normalizeText } from '../lib/util.mjs';

/** Levenshtein distance between two sequences (arrays or strings). */
export function editDistance(a, b) {
  const n = a.length, m = b.length; if (!n) return m; if (!m) return n;
  let prev = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const cur = [i];
    for (let j = 1; j <= m; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[m];
}
/** @returns {{errors:number, ref_len:number, rate:number}} rate in [0,inf); 0/0 => 0 */
export function wer(ref, hyp) { const r = tokenize(ref), h = tokenize(hyp), errors = editDistance(r, h); return { errors, ref_len: r.length, rate: r.length ? errors / r.length : (h.length ? 1 : 0) }; }
export function cer(ref, hyp) { const r = [...normalizeText(ref).replace(/\s/g, '')], h = [...normalizeText(hyp).replace(/\s/g, '')], errors = editDistance(r, h); return { errors, ref_len: r.length, rate: r.length ? errors / r.length : (h.length ? 1 : 0) }; }

/** Multiset intersection size. */
export function multisetMatched(ref, hyp) {
  const bag = new Map(); for (const t of ref) bag.set(t, (bag.get(t) ?? 0) + 1);
  let m = 0; for (const t of hyp) { const c = bag.get(t) ?? 0; if (c > 0) { m++; bag.set(t, c - 1); } }
  return m;
}
/** Per-category critical-token counts for one (reference, hypothesis) pair. recall/precision are null when undefined. */
export function criticalScores(refText, hypText) {
  const R = extractCritical(refText), H = extractCritical(hypText), out = {};
  for (const c of CATEGORIES) { const matched = multisetMatched(R[c], H[c]); out[c] = { ref: R[c].length, hyp: H[c].length, matched, recall: R[c].length ? matched / R[c].length : null, precision: H[c].length ? matched / H[c].length : null }; }
  return out;
}
/** Sum category counts over items and derive recall/precision. @param {Record<string,{ref:number,hyp:number,matched:number}>[]} list */
export function aggregateCritical(list) {
  const out = {};
  for (const c of CATEGORIES) {
    const ref = list.reduce((s, x) => s + x[c].ref, 0), hyp = list.reduce((s, x) => s + x[c].hyp, 0), matched = list.reduce((s, x) => s + x[c].matched, 0);
    out[c] = { ref, hyp, matched, recall: ref ? matched / ref : null, precision: hyp ? matched / hyp : null };
  }
  return out;
}
