// Reproducible benchmark harness (ASR transcript fidelity + extraction fidelity). Systems are plain functions; no network, no model download.
import { wer, cer, criticalScores, aggregateCritical } from './metrics.mjs';
import { compareFacts, medKey, allergyKey } from './fidelity.mjs';
import { decideNonInferiority, bootstrapCI } from './stats.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { digestOf } from '../lib/util.mjs';
import { CATEGORIES } from '../lexicon/critical.mjs';

/** @param {{id:string, reference_text:string}[]} items @param {(item:object)=>string|Promise<string>} transcribe */
export async function evaluateAsr(items, transcribe) {
  const per = [];
  for (const it of items) {
    const hyp = await transcribe(it);
    if (typeof hyp !== 'string') throw new TypeError(`system returned non-string for ${it.id}`);
    per.push({ id: it.id, wer: wer(it.reference_text, hyp), cer: cer(it.reference_text, hyp), critical: criticalScores(it.reference_text, hyp) });
  }
  const errors = per.reduce((s, p) => s + p.wer.errors, 0), len = per.reduce((s, p) => s + p.wer.ref_len, 0), cerr = per.reduce((s, p) => s + p.cer.errors, 0), clen = per.reduce((s, p) => s + p.cer.ref_len, 0);
  return { per_item: per, summary: { items: per.length, wer: len ? errors / len : 0, cer: clen ? cerr / clen : 0, critical: aggregateCritical(per.map((p) => p.critical)) } };
}

/** Extraction fidelity over fixtures: `extract(record)` -> {medicacoes:[{nome,dose,unidade,support}], negados:[...], alergias:[{substancia,status,support}]} */
export async function evaluateExtraction(records, extract) {
  const agg = { med: { tp: 0, fn: 0, fp: 0 }, allergy: { tp: 0, fn: 0, fp: 0 } }, unsupported = [], polarity = [], hallucinations = [];
  for (const r of records) {
    const out = await extract(r);
    const med = compareFacts({ truth: r.labels.medicacoes, extracted: out.medicacoes, key: medKey, source: r.text });
    const al = compareFacts({ truth: r.labels.alergias, extracted: out.alergias, key: allergyKey, polarityKey: (a) => a.substancia, status: (a) => a.status, source: r.text });
    agg.med.tp += med.tp; agg.med.fn += med.omissions.length; agg.med.fp += med.hallucinations.length;
    agg.allergy.tp += al.tp; agg.allergy.fn += al.omissions.length; agg.allergy.fp += al.hallucinations.length;
    unsupported.push(...med.unsupported.map((k) => `${r.record_id}:${k}`), ...al.unsupported.map((k) => `${r.record_id}:${k}`));
    polarity.push(...al.polarity_errors.map((k) => `${r.record_id}:${k}`));
    hallucinations.push(...med.hallucinations.map((k) => `${r.record_id}:${k}`), ...al.hallucinations.map((k) => `${r.record_id}:${k}`));
  }
  const rate = (a, b) => (a + b ? a / (a + b) : null), f = (x) => ({ ...x, precision: rate(x.tp, x.fp), recall: rate(x.tp, x.fn) });
  return { medicacoes: f(agg.med), alergias: f(agg.allergy), unsupported_facts: unsupported, polarity_errors: polarity, hallucinations };
}

/**
 * Baseline (e.g. current API provider) vs candidate (e.g. Core model) on identical items. Deterministic given the seed.
 * @returns {Promise<object>} report object (always carries the mandatory banner)
 */
export async function compareSystems({ items, baseline, candidate, seed = 'nexa-core-eval', iterations = 1000, marginPp = 1.0, title = 'Baseline vs Candidate' }) {
  const b = await evaluateAsr(items, baseline.transcribe), c = await evaluateAsr(items, candidate.transcribe);
  const decision = decideNonInferiority(b.per_item, c.per_item, { marginPp, seed, iterations });
  const ci = (arr) => bootstrapCI(items.length, (idx) => { let e = 0, l = 0; for (const i of idx) { e += arr[i].wer.errors; l += arr[i].wer.ref_len; } return l ? 100 * e / l : 0; }, { seed, iterations });
  return { schema_version: 'nexa-core-eval-report-v1', banner: BANNER, title, seed, iterations, dataset: { items: items.length, digest: digestOf(items.map((i) => [i.id, i.reference_text])) },
    systems: { baseline: { name: baseline.name, summary: b.summary, wer_pct_ci: ci(b.per_item) }, candidate: { name: candidate.name, summary: c.summary, wer_pct_ci: ci(c.per_item) } },
    decision, disclaimer: 'Synthetic fixtures only. Results do not support any clinical claim.' };
}
/** API-vs-Core comparison: the provider currently in use is the baseline; Core is the candidate. */
export const compareApiVsCore = ({ items, api, core, ...rest }) => compareSystems({ items, baseline: api, candidate: core, title: `API (${api.name}) vs Core (${core.name})`, ...rest });
export { CATEGORIES };
