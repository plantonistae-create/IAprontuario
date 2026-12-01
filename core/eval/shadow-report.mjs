// Shadow-mode comparison report: the SERVED (primary) output is produced exactly as without a shadow; the shadow candidate is only scored and diffed.
// Verifies per record that the served output is byte-identical to a control run of the primary adapter alone. SYNTHETIC ONLY; not a clinical claim.
import { BANNER } from '../schemas/manifests.mjs';
import { canonicalize, digestOf } from '../lib/util.mjs';
import { compareFacts, medKey, allergyKey } from './fidelity.mjs';

const SCORERS = {
  medicacoes: { truth: (l) => l.medicacoes ?? [], items: (o) => o.items, key: medKey },
  alergias: { truth: (l) => l.alergias ?? [], items: (o) => o.items, key: allergyKey },
};
const f1 = (tp, fp, fn) => { const p = tp + fp ? tp / (tp + fp) : null, r = tp + fn ? tp / (tp + fn) : null; return { precision: p, recall: r, f1: p !== null && r !== null && p + r > 0 ? (2 * p * r) / (p + r) : null }; };

/** @param {{router, registry, component:'medicacoes'|'alergias', primary:string, shadow:string, records:object[]}} p  (router must already route {primary, shadow}) */
export async function shadowReport({ router, registry, component, primary, shadow, records, title = 'Shadow-mode comparison' }) {
  const sc = SCORERS[component]; if (!sc) throw new Error(`no scorer for ${component}`);
  const tot = { primary: { tp: 0, fp: 0, fn: 0 }, shadow: { tp: 0, fp: 0, fn: 0 } }, d = { identical: 0, differing: 0, shadow_failed: 0, shadow_better: 0, shadow_worse: 0, served_altered: 0, provenance_missing: 0 };
  const diffExamples = [];
  for (const r of records) {
    const input = { turns: r.turns }, res = await router.run(component, input), control = await registry.get(primary).run(structuredClone(input), {});
    if (canonicalize(res.output) !== canonicalize(control)) d.served_altered++;
    if (!['provider', 'model', 'model_version', 'pipeline_version'].every((k) => res.provenance[k])) d.provenance_missing++;
    const sRun = res.shadow;
    const score = (out) => compareFacts({ truth: sc.truth(r.labels), extracted: sc.items(out), key: sc.key });
    const p = score(res.output); tot.primary.tp += p.tp; tot.primary.fp += p.hallucinations.length; tot.primary.fn += p.omissions.length;
    if (!sRun || sRun.status !== 'ok') { d.shadow_failed++; continue; }
    const shadowOut = await registry.get(shadow).run(structuredClone(input), {}), s = score(shadowOut);
    tot.shadow.tp += s.tp; tot.shadow.fp += s.hallucinations.length; tot.shadow.fn += s.omissions.length;
    if (sRun.identical) d.identical++; else { d.differing++; if (diffExamples.length < 5) diffExamples.push({ record: r.record_id, paths: sRun.diff.slice(0, 3).map((x) => x.path) }); }
    const ep = p.hallucinations.length + p.omissions.length, es = s.hallucinations.length + s.omissions.length;
    if (es < ep) d.shadow_better++; else if (es > ep) d.shadow_worse++;
  }
  const rep = { schema_version: 'nexa-core-shadow-report-v1', banner: BANNER, title, component, status: 'NOT_CLINICALLY_VALIDATED', records: records.length, primary: { adapter: primary, ...tot.primary, ...f1(tot.primary.tp, tot.primary.fp, tot.primary.fn) }, shadow: { adapter: shadow, ...tot.shadow, ...f1(tot.shadow.tp, tot.shadow.fp, tot.shadow.fn) }, agreement: d, diff_examples: diffExamples,
    invariants: { served_output_unaltered: d.served_altered === 0, provenance_complete: d.provenance_missing === 0 }, disclaimer: 'Synthetic data only. The shadow candidate never served any output. No clinical claim.' };
  return { ...rep, report_digest: digestOf(rep) };
}
