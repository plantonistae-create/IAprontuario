// Calibration of (heuristic) confidences: reliability bins, expected calibration error (ECE), Brier score. Pure and deterministic.
// Rule-based baselines emit no confidence; the harness derives a structural one (see diverse-eval.confidence). Reported only to show it does NOT transfer to diverse data.
export function calibrationReport(points, { bins = 5 } = {}) {
  const n = points.length;
  if (!n) return { n: 0, ece: null, brier: null, accuracy: null, bins: [] };
  const B = Array.from({ length: bins }, (_, i) => ({ lo: i / bins, hi: (i + 1) / bins, n: 0, conf: 0, acc: 0 }));
  for (const p of points) { const b = B[Math.min(bins - 1, Math.floor(p.confidence * bins))]; b.n++; b.conf += p.confidence; b.acc += p.correct ? 1 : 0; }
  let ece = 0;
  const out = B.map((b) => { const c = b.n ? b.conf / b.n : null, a = b.n ? b.acc / b.n : null; if (b.n) ece += (b.n / n) * Math.abs(c - a); return { lo: b.lo, hi: b.hi, n: b.n, mean_confidence: c, accuracy: a }; });
  return { n, ece, brier: points.reduce((s, p) => s + (p.confidence - (p.correct ? 1 : 0)) ** 2, 0) / n, accuracy: points.filter((p) => p.correct).length / n, bins: out };
}
