// S8.0 abstention: isotonic (pool-adjacent-violators) calibration of raw confidences, coverage-vs-risk curves, threshold selection ON TRAIN ONLY, and an answer/abstain decision
// that escalates abstained items to a human reviewer or the current-API fallback. Pure, deterministic. SYNTHETIC ONLY; calibration learned on synthetic data does not transfer.
import { CoreError } from '../../lib/util.mjs';

/** points: [{confidence, correct}] -> piecewise-constant isotonic map {xs:number[], ys:number[]} (xs = upper edge of each block). */
export function fitCalibrator(points) {
  if (!points.length) throw new CoreError('CALIBRATION_EMPTY');
  const s = [...points].sort((a, b) => a.confidence - b.confidence), blocks = [];
  for (const p of s) {
    blocks.push({ sum: p.correct ? 1 : 0, n: 1, hi: p.confidence });
    while (blocks.length > 1 && blocks.at(-2).sum / blocks.at(-2).n > blocks.at(-1).sum / blocks.at(-1).n) { const b = blocks.pop(), a = blocks.pop(); blocks.push({ sum: a.sum + b.sum, n: a.n + b.n, hi: b.hi }); }
  }
  return { xs: blocks.map((b) => b.hi), ys: blocks.map((b) => b.sum / b.n), n: points.length };
}
export function applyCalibrator(cal, c) { for (let i = 0; i < cal.xs.length; i++) if (c <= cal.xs[i]) return cal.ys[i]; return cal.ys.at(-1); }

/** Coverage/risk table: keep items with calibrated confidence >= tau. risk = 1 - precision of kept items. */
export function coverageRisk(points, cal, taus = [0, 0.5, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99, 1]) {
  const sc = points.map((p) => ({ q: applyCalibrator(cal, p.confidence), correct: p.correct })), n = sc.length;
  return taus.map((tau) => { const kept = sc.filter((p) => p.q >= tau); return { tau, n_kept: kept.length, coverage: n ? kept.length / n : null, errors_kept: kept.filter((p) => !p.correct).length, risk: kept.length ? kept.filter((p) => !p.correct).length / kept.length : null }; });
}
/** Smallest tau (from candidates) whose risk on the given (TRAIN) points is <= targetRisk; null if none. */
export function chooseThreshold(points, cal, targetRisk, taus = [0, 0.5, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99, 1]) {
  const rows = coverageRisk(points, cal, taus); const ok = rows.filter((r) => r.risk !== null && r.risk <= targetRisk);
  return ok.length ? ok[0].tau : null;
}
/**
 * Decide per item. Abstain when calibrated confidence < tau, when tau is null (no safe operating point), or when the record carries a blocking review flag for that entity.
 * @returns {{answered:object[], abstained:object[], route:'ANSWER'|'ESCALATE_HUMAN_OR_API'}}
 */
export function decide(items, cal, tau, { blockingFlags = [] } = {}) {
  const answered = [], abstained = [];
  for (const it of items) {
    const q = applyCalibrator(cal, it.confidence ?? 0), blocked = blockingFlags.some((f) => f.name && f.name === (it.nome ?? it.substancia));
    if (tau === null || q < tau || blocked) abstained.push({ ...it, calibrated_confidence: q, abstain_reason: tau === null ? 'NO_SAFE_THRESHOLD' : blocked ? 'BLOCKING_REVIEW_FLAG' : 'BELOW_THRESHOLD' }); else answered.push({ ...it, calibrated_confidence: q });
  }
  return { answered, abstained, route: abstained.length ? 'ESCALATE_HUMAN_OR_API' : 'ANSWER' };
}
export const BLOCKING_FLAG_CODES = new Set(['DOSE_MISSING', 'DOSE_IMPLAUSIBLE', 'FUZZY_NAME', 'MENTION_HEDGED', 'DOSE_CORRECTED_IN_UTTERANCE', 'PRESCRIPTION_WITHOUT_RESOLVABLE_NAME', 'ALLERGY_HEDGED', 'ALLERGY_UNRESOLVED_SUBSTANCE', 'DRUG_MENTION_UNCLASSIFIED']);
