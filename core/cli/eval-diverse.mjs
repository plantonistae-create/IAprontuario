#!/usr/bin/env node
// Reproduces every number quoted in docs/NEXA_S79_CORE_PHASE2_REPORT.md. Prints JSON to stdout; writes nothing; no network. SYNTHETIC ONLY.
//   node core/cli/eval-diverse.mjs [--markdown]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadDiverse, DIVERSE_DIR } from '../fixtures/diverse/load.mjs';
import { parseJsonl } from '../lib/util.mjs';
import { evaluateSections, evaluateDiarization } from '../eval/diverse-eval.mjs';
import { compareDiversity } from '../eval/diversity.mjs';
import { calibrationReport } from '../eval/calibration.mjs';
import { criticalNonInferiority } from '../eval/critical-ni.mjs';
import { buildScorecard } from '../eval/readiness.mjs';
import { COMPLAINTS, ANTECEDENTES, MEDS, RX } from '../fixtures/diverse/catalog.mjs';
import { createFakeAdapters } from '../components/adapters/fake.mjs';
import { BANNER } from '../schemas/manifests.mjs';

const slim = (r) => ({ records: r.records, micro_f1: r.micro_all_sections.f1, sections: Object.fromEntries(Object.entries(r.sections).map(([k, v]) => [k, v.f1 !== undefined ? { f1: v.f1, precision: v.precision, recall: v.recall, ci95: [v.f1_ci.lo, v.f1_ci.hi] } : v])), errors: r.errors });
const loadFixtures = () => parseJsonl(readFileSync(join(fileURLToPath(new URL('../fixtures/', import.meta.url)), 'synthetic-consultations.jsonl'), 'utf8'));
export function runEval() {
  const D = loadDiverse(), T = loadFixtures(), M = JSON.parse(readFileSync(join(DIVERSE_DIR, 'splits-manifest.json'), 'utf8')), testIds = new Set(M.splits.test), test = D.records.filter((r) => testIds.has(r.record_id));
  const mask = [...COMPLAINTS.flatMap((c) => [c.canon, ...c.spoken]), ...ANTECEDENTES.map((a) => a.canon), ...MEDS.flatMap((m) => m.brands), ...RX.flatMap((m) => m.brands), 'dor', 'cabeca', 'tosse', 'tontura', 'cansaco', 'enjoo', 'hipertensao', 'diabetes', 'gastrite', 'asma', 'enxaqueca', 'hipotireoidismo'];
  const tmpl = evaluateSections(T), clean = evaluateSections(D.records, D.goldById), noisy = evaluateSections(D.records, D.goldById, { mode: 'noisy_high' }), cleanTest = evaluateSections(test, D.goldById);
  const diar = createFakeAdapters().find((a) => a.component === 'diarization').run, e2e = evaluateSections(D.records, D.goldById, { diarize: diar });
  const items = D.records.map((r) => ({ id: r.record_id, reference_text: r.text })), txt = (lvl) => new Map(D.records.map((r) => [r.record_id, D.goldById.get(r.record_id).noisy[lvl].map((t) => t.text).join(' ')]));
  const low = txt('low'), high = txt('high'), ni = criticalNonInferiority(items, (i) => low.get(i.id), (i) => high.get(i.id), { minRef: 100 });
  const dT = evaluateDiarization(test), sc = buildScorecard({ sections: cleanTest, diarization: dT, criticalNi: ni, werDeltaPp: null, nItems: test.length });
  return { banner: BANNER, status: 'NOT_CLINICALLY_VALIDATED', data: { template_records: T.length, diverse_records: D.records.length, test_records: test.length, test_set_digest: M.frozen_test_set.digest },
    diversity: compareDiversity(T, D.records, { maskVocab: mask }), baseline: { template_clean: slim(tmpl), diverse_clean: slim(clean), diverse_noisy_high: slim(noisy), diverse_frozen_test_clean: slim(cleanTest), diverse_end_to_end_fake_diarizer: { speaker_attribution: e2e.errors.speaker_attribution } },
    diarization: { template: evaluateDiarization(T), diverse: evaluateDiarization(D.records) }, calibration: { template: calibrationReport(tmpl.calibration_points), diverse: calibrationReport(clean.calibration_points) },
    critical_token_non_inferiority_low_vs_high_noise: ni, scorecard_on_frozen_test: { summary: sc.summary, rows: sc.rows.map((r) => ({ component: r.component, verdict: r.verdict, reasons: r.reasons.slice(0, 4) })) } };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.stdout.write(JSON.stringify(runEval(), null, 1) + '\n');
