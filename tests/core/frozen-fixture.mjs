// Self-contained synthetic records for testing the frozen-run mechanism, including calibration.
import { splitDigest } from '../../core/dataset/diverse-splits.mjs';
export const FIXTURE_LABEL = 'open synthetic mechanism fixture';
export function openFixtureSource(n = 8) {
  const make = (record_id, dose) => {
    const turns = [{ speaker: 'medico', text: 'Qual medicamento usa?' }, { speaker: 'paciente', text: `Tomo losartana ${dose} mg.` }];
    return { record_id, turns, text: turns.map((t) => t.text).join(' '), labels: { medicacoes: [{ nome: 'losartana', dose: String(dose), unidade: 'mg' }] } };
  };
  const train = [make('mechanism-train-1', 25)], recs = Array.from({ length: n }, (_, i) => make(`mechanism-test-${i + 1}`, 50));
  const records = [...train, ...recs], gold = records.map((r) => ({ record_id: r.record_id, facts: [], noisy: { low: r.turns, high: r.turns } }));
  const ids = recs.map((r) => r.record_id), digest = splitDigest(recs, ids);
  const D = { records, gold, goldById: new Map(gold.map((g) => [g.record_id, g])) };
  return { kind: 'open_fixture', label: FIXTURE_LABEL, D, M: { splits: { train: train.map((r) => r.record_id), test: ids }, frozen_test_set: { digest, count: ids.length } }, pinned: digest, devIds: new Set(records.map((r) => r.record_id)) };
}
