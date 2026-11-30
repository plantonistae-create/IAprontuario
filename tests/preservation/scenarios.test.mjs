import test from 'node:test';
import assert from 'node:assert/strict';
import { SCENARIOS, runScenario } from '../../preservation/sim/scenarios.mjs';

const SEEDS = ['seed-1', 'seed-2', 'seed-3'];
const HEAVY = new Set(['sixty_minute_session_1800_chunks', 'crash_point_enumeration']);
for (const name of Object.keys(SCENARIOS)) {
  for (const seed of HEAVY.has(name) ? SEEDS.slice(0, 1) : SEEDS) {
    test(`scenario ${name} [${seed}]`, { timeout: 280_000 }, async () => { const r = await runScenario(name, seed); assert.equal(r.ok, true); });
  }
}
test('scenarios are deterministic for a given seed (same retries/outcomes)', async () => {
  const a = await runScenario('network_flapping', 'det-1'), b = await runScenario('network_flapping', 'det-1');
  assert.equal(a.retries, b.retries); assert.equal(a.readbackMismatch, b.readbackMismatch);
});
