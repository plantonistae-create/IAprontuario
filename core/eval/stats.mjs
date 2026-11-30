// Bootstrap confidence intervals (fixed seed) and the non-inferiority decision rule (candidate vs baseline).
import { mulberry32, seedFromString, CoreError } from '../lib/util.mjs';
import { CATEGORIES } from '../lexicon/critical.mjs';
import { aggregateCritical } from './metrics.mjs';

/** Percentile bootstrap over item indices. @param {number} n items @param {(idx:number[])=>number} stat */
export function bootstrapCI(n, stat, { seed = 'nexa-core-eval', iterations = 1000, alpha = 0.05 } = {}) {
  if (!(n > 0)) throw new CoreError('BOOTSTRAP_EMPTY');
  const rnd = mulberry32(seedFromString(seed)), vals = [];
  for (let it = 0; it < iterations; it++) { const idx = Array.from({ length: n }, () => Math.floor(rnd() * n)); vals.push(stat(idx)); }
  vals.sort((a, b) => a - b);
  const q = (p) => vals[Math.min(vals.length - 1, Math.max(0, Math.floor(p * vals.length)))];
  return { point: stat(Array.from({ length: n }, (_, i) => i)), lo: q(alpha / 2), hi: q(1 - alpha / 2), iterations, alpha, seed };
}

const corpusWer = (items, idx) => { let e = 0, l = 0; for (const i of idx) { e += items[i].wer.errors; l += items[i].wer.ref_len; } return l ? e / l : 0; };

/**
 * Non-inferiority rule: candidate is NON_INFERIOR iff
 *   (1) corpus WER increase <= marginPp percentage points (default 1.0), AND
 *   (2) no net loss of critical tokens: for EVERY category, matched(candidate) >= matched(baseline).
 * Items must be paired (same order/ids). The bootstrap CI of the WER delta is reported, not used for the verdict.
 * @param {{id:string, wer:{errors:number,ref_len:number}, critical:Record<string,{ref:number,hyp:number,matched:number}>}[]} baseline
 */
export function decideNonInferiority(baseline, candidate, { marginPp = 1.0, seed = 'nexa-core-eval', iterations = 1000 } = {}) {
  if (baseline.length !== candidate.length || !baseline.length) throw new CoreError('PAIRING_MISMATCH', 'baseline/candidate item counts differ or are empty');
  baseline.forEach((b, i) => { if (b.id !== candidate[i].id) throw new CoreError('PAIRING_MISMATCH', `item ${i} id differs`); });
  const delta = (idx) => 100 * (corpusWer(candidate, idx) - corpusWer(baseline, idx));
  const ci = bootstrapCI(baseline.length, delta, { seed, iterations });
  const bAgg = aggregateCritical(baseline.map((x) => x.critical)), cAgg = aggregateCritical(candidate.map((x) => x.critical));
  const categories = {}, reasons = [];
  for (const c of CATEGORIES) {
    const net = cAgg[c].matched - bAgg[c].matched; categories[c] = { baseline_matched: bAgg[c].matched, candidate_matched: cAgg[c].matched, ref: bAgg[c].ref, net_change: net };
    if (net < 0) reasons.push(`CRITICAL_NET_LOSS:${c}:${net}`);
  }
  if (ci.point > marginPp) reasons.push(`WER_INCREASE_EXCEEDS_MARGIN:${ci.point.toFixed(3)}pp>${marginPp}pp`);
  const totalRef = Object.values(bAgg).reduce((s, x) => s + x.ref, 0), warnings = [];
  if (totalRef < 150) warnings.push(`LOW_CRITICAL_SAMPLE:${totalRef}<150`);
  if (ci.hi > marginPp) warnings.push(`CI_UPPER_EXCEEDS_MARGIN:${ci.hi.toFixed(3)}pp`);
  return { decision: reasons.length ? 'NOT_NON_INFERIOR' : 'NON_INFERIOR', margin_pp: marginPp, delta_wer_pp: ci, categories, reasons, warnings, items: baseline.length };
}
