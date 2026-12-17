// OPEN development fixture for testing the frozen-run MECHANISM. It is built ONLY from the development splits (train/validation via loadDev) — never from the consumed frozen split.
// The "test" role here is played by a handful of validation records; the digest is computed from them, so integrity/tamper checks are real while no protected record is read or evaluated.
import { loadDev } from '../../core/dev/dev-data.mjs';
import { splitDigest } from '../../core/dataset/diverse-splits.mjs';
export const FIXTURE_LABEL = 'open development fixture (validation records standing in for the frozen role) — NOT the consumed split';
export function openFixtureSource(n = 8) {
  const dev = loadDev(), recs = dev.validation.slice(0, n), ids = recs.map((r) => r.record_id), digest = splitDigest(recs, ids);
  const D = { records: recs, goldById: dev.goldById, gold: [...dev.goldById.values()] };
  return { kind: 'open_fixture', label: FIXTURE_LABEL, D, M: { splits: { test: ids }, frozen_test_set: { digest, count: ids.length } }, pinned: digest, devIds: new Set(ids) };
}
