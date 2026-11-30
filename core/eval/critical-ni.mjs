// Critical-token non-inferiority with paired bootstrap confidence intervals, per category.
// Unlike stats.decideNonInferiority (net-count rule), this uses recall DIFFERENCE with CI: category is NON_INFERIOR only if the lower CI bound of
// (candidate recall - baseline recall) >= -margin; INCONCLUSIVE when the reference token count is below minRef (cannot support a claim); otherwise INFERIOR.
import { criticalScores } from './metrics.mjs';
import { CATEGORIES } from '../lexicon/critical.mjs';
import { mulberry32, seedFromString, CoreError } from '../lib/util.mjs';

/** @param {{id:string, reference_text:string}[]} items @param {(item)=>string} baseline @param {(item)=>string} candidate */
export function criticalNonInferiority(items, baseline, candidate, { margin = 0.02, minRef = 100, iterations = 1000, seed = 'nexa-s79-critical-ni', alpha = 0.05 } = {}) {
  if (!items.length) throw new CoreError('NI_EMPTY');
  const bs = items.map((it) => criticalScores(it.reference_text, baseline(it))), cs = items.map((it) => criticalScores(it.reference_text, candidate(it)));
  const recall = (arr, c, idx) => { let m = 0, r = 0; for (const i of idx) { m += arr[i][c].matched; r += arr[i][c].ref; } return r ? m / r : null; };
  const all = items.map((_, i) => i), rnd = mulberry32(seedFromString(seed)), draws = Array.from({ length: iterations }, () => Array.from({ length: items.length }, () => Math.floor(rnd() * items.length)));
  const categories = {}; let verdict = 'NON_INFERIOR';
  for (const c of CATEGORIES) {
    const ref = all.reduce((s, i) => s + bs[i][c].ref, 0), b = recall(bs, c, all), k = recall(cs, c, all);
    if (!ref) { categories[c] = { ref, status: 'INCONCLUSIVE', reason: 'NO_REFERENCE_TOKENS' }; verdict = 'INCONCLUSIVE'; continue; }
    const ds = draws.map((idx) => { const x = recall(cs, c, idx), y = recall(bs, c, idx); return x === null || y === null ? 0 : x - y; }).sort((p, q) => p - q);
    const lo = ds[Math.floor((alpha / 2) * iterations)], hi = ds[Math.min(iterations - 1, Math.floor((1 - alpha / 2) * iterations))];
    const status = ref < minRef ? 'INCONCLUSIVE' : lo >= -margin ? 'NON_INFERIOR' : 'INFERIOR';
    categories[c] = { ref, baseline_recall: b, candidate_recall: k, delta: k - b, ci: { lo, hi }, status, ...(status === 'INCONCLUSIVE' ? { reason: `REF_BELOW_MIN:${ref}<${minRef}` } : {}) };
    if (status === 'INFERIOR') verdict = 'INFERIOR'; else if (status === 'INCONCLUSIVE' && verdict !== 'INFERIOR') verdict = 'INCONCLUSIVE';
  }
  return { rule: `per-category lower CI bound of recall delta >= -${margin}; INCONCLUSIVE if reference tokens < ${minRef}`, margin, min_ref: minRef, iterations, seed, items: items.length, verdict, categories };
}
