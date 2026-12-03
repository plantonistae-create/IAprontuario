// Reviewed Standard public pricing. Costs are estimates in integer nanoUSD.
// Keep this version immutable once accepted by the ledger.
export const PRICE_VERSION = 'openai-public-2026-12-03-v1';
export const PRICE_SOURCES = Object.freeze({
  standard: 'https://developers.openai.com/api/docs/pricing?latest-pricing-expanded=true',
  luna: 'https://developers.openai.com/api/docs/models/gpt-5.6-luna',
  terra: 'https://developers.openai.com/api/docs/models/gpt-5.6-terra',
  transcribe: 'https://developers.openai.com/api/docs/models/gpt-4o-transcribe',
  mini_transcribe: 'https://developers.openai.com/api/docs/models/gpt-4o-mini-transcribe',
  token_audio: 'https://developers.openai.com/cookbook/examples/realtime_out_of_band_transcription',
});

const textRates = new Map([
  ['gpt-5.6-luna', [200, 20, 1200]],
  ['gpt-5.6-terra', [2000, 200, 12000]],
]);
// Provider list estimates, not a contract for duration-based charges on token-billed models.
const audioEstimatePerMinute = new Map([
  ['gpt-4o-transcribe', 6_000_000],
  ['gpt-4o-mini-transcribe', 3_000_000],
]);
const unpriced = Object.freeze({ estimated_nusd: null, price_version: null });

function amount(qty, rates) {
  const total = qty.reduce((sum, value, index) => sum + value * rates[index], 0);
  return Number.isSafeInteger(total) && total >= 0 ? total : null;
}

export function estimateUsage(metric, { audioInputTokens = null, textInputTokens = null, serviceTier = null } = {}) {
  if (metric.provider !== 'openai' || metric.usage_source !== 'provider' ||
      (serviceTier !== null && !['default', 'standard'].includes(serviceTier))) return unpriced;
  const { model, input_tokens: input, output_tokens: output, cached_tokens: cached, audio_ms: audio } = metric;
  let total = null;
  const textRate = textRates.get(model);
  if (textRate && input !== null && input <= 272_000 && output !== null && (cached !== null || input === 0)) {
    // The official model pages and central table give different long-context output multipliers.
    total = amount([input - (cached ?? 0), cached ?? 0, output], textRate);
  } else if (model === 'gpt-4o-transcribe' && input !== null && output !== null &&
      audioInputTokens !== null && textInputTokens !== null && audioInputTokens + textInputTokens === input &&
      (cached === null || cached === 0)) {
    total = amount([audioInputTokens, textInputTokens, output], [6000, 2500, 10000]);
  } else if (audio !== null && audioEstimatePerMinute.has(model)) {
    total = Math.round((audio * audioEstimatePerMinute.get(model)) / 60_000);
  }
  return total === null ? unpriced : { estimated_nusd: total, price_version: PRICE_VERSION };
}
