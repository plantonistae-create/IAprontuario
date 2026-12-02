// S10.1 — offline cost model + usage report. Pure; no network, no clinical data.
// Prices: official OpenAI pricing page, fetched 2026-12-01 (standard tier, short context). Review before relying on them.
export const PRICES = Object.freeze({
  'gpt-5.6-luna': { in: 0.20, cached: 0.02, out: 1.20 },
  'gpt-5.6-terra': { in: 2.00, cached: 0.20, out: 12.00 },
  'gpt-4o-transcribe': { perMin: 0.006 },
  'gpt-4o-mini-transcribe': { perMin: 0.003 },
  'gpt-4o-transcribe-diarize': { perMin: 0.006 },
  // Realtime audio-in is billed per audio token; usage events carry tokens. Audio rates = upper bound (text: 0.60/0.06/2.40).
  'gpt-realtime-2.1-mini': { in: 10.0, cached: 0.30, out: 20.0 },
});
const M = 1e6;
export function eventCost(ev, prices = PRICES) {
  const p = prices[ev.model];
  if (!p) return { usd: null, reason: 'model_unpriced' };
  if (p.perMin != null) {
    if (typeof ev.audio_seconds === 'number') return { usd: (ev.audio_seconds / 60) * p.perMin, basis: 'audio_seconds' };
    return { usd: null, reason: 'no_audio_seconds' }; // token-only transcribe events cannot be priced per minute; never guessed
  }
  const inT = ev.input_tokens || 0, cached = Math.min(ev.cached_tokens || 0, inT), out = ev.output_tokens || 0;
  return { usd: ((inT - cached) * p.in + cached * p.cached + out * p.out) / M, basis: 'tokens' };
}
export function aggregate(events, prices = PRICES) {
  const by = {}; let usd = 0, unpriced = 0;
  for (const ev of events) {
    if (ev?.event !== 'nexa_ai_usage_v1') continue;
    const a = (by[`${ev.capability}|${ev.model}`] ||= { calls: 0, input_tokens: 0, cached_tokens: 0, output_tokens: 0, usd: 0, unpriced: 0 });
    a.calls++; a.input_tokens += ev.input_tokens || 0; a.cached_tokens += ev.cached_tokens || 0; a.output_tokens += ev.output_tokens || 0;
    const c = eventCost(ev, prices);
    if (c.usd == null) { a.unpriced++; unpriced++; } else { a.usd += c.usd; usd += c.usd; }
  }
  return { by, usd, unpriced };
}
// Consultations count comes from an aggregate DB count in the same window (events carry no identifiers by design).
export const perConsultation = (agg, consultations) => (consultations > 0 ? agg.usd / consultations : null);
export const weeklyProjection = (usdWindow, windowDays) => (windowDays > 0 ? (usdWindow / windowDays) * 7 : null);

// Radar cadence simulator on a SYNTHETIC growth curve: every remote call re-sends the whole transcript. ESTIMATE only, never a measurement.
export function simulateRadar({ minutes, wordsPerMin = 130, tokensPerWord = 1.6, fixedTokens = 2600, outTokens = 350, gapSec, changeEverySec = 8, cachedShare = 0 }, prices = PRICES, model = 'gpt-5.6-luna') {
  const p = prices[model]; let calls = 0, inTok = 0, last = -Infinity;
  for (let t = changeEverySec; t <= minutes * 60; t += changeEverySec) {
    if (t - last < gapSec) continue; last = t; calls++;
    inTok += fixedTokens + (t / 60) * wordsPerMin * tokensPerWord;
  }
  const out = calls * outTokens, cached = inTok * cachedShare;
  return { calls, input_tokens: Math.round(inTok), output_tokens: out, usd: ((inTok - cached) * p.in + cached * p.cached + out * p.out) / M };
}
