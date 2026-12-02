import test from 'node:test';
import assert from 'node:assert/strict';
import { eventCost, aggregate, perConsultation, weeklyProjection, simulateRadar, PRICES } from '../scripts/s101-cost-model.mjs';
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
test('token pricing with cached discount (synthetic)', () => {
  const c = eventCost({ model: 'gpt-5.6-terra', input_tokens: 10000, cached_tokens: 4000, output_tokens: 1000 });
  near(c.usd, (6000 * 2 + 4000 * 0.2 + 1000 * 12) / 1e6);
});
test('per-minute transcription needs audio_seconds; token-only is reported as unpriced, never guessed', () => {
  near(eventCost({ model: 'gpt-4o-transcribe', audio_seconds: 120 }).usd, 0.012);
  assert.equal(eventCost({ model: 'gpt-4o-transcribe', input_tokens: 100, output_tokens: 33 }).usd, null);
  assert.equal(eventCost({ model: 'unknown-model', input_tokens: 1 }).usd, null);
});
test('aggregate ignores foreign events and counts unpriced', () => {
  const a = aggregate([{ event: 'x' }, { event: 'nexa_ai_usage_v1', capability: 'realtime.radar', model: 'gpt-5.6-luna', input_tokens: 1e6, output_tokens: 0 }, { event: 'nexa_ai_usage_v1', capability: 'final.transcription', model: 'gpt-4o-transcribe', input_tokens: 5 }]);
  near(a.usd, 0.2); assert.equal(a.unpriced, 1);
  near(perConsultation(a, 2), 0.1); near(weeklyProjection(1, 2), 3.5); assert.equal(perConsultation(a, 0), null);
});
test('radar simulator: wider spacing never increases calls or cost (synthetic estimate)', () => {
  const base = { minutes: 15, gapSec: 1.5 };
  const costs = [1.5, 8, 20, 45].map((g) => simulateRadar({ ...base, gapSec: g }));
  for (let i = 1; i < costs.length; i++) { assert.ok(costs[i].calls <= costs[i - 1].calls); assert.ok(costs[i].usd <= costs[i - 1].usd); }
  assert.ok(PRICES['gpt-5.6-luna'].in === 0.2);
});
