#!/usr/bin/env node
// NEXA Core benchmark runner: benchmarks any extraction adapter on the TRAIN/VALIDATION splits (never the held-out split), reports critical-error rates with bootstrap CIs, aggregate F1,
// latency percentiles and peak RSS, and writes JSON + Markdown carrying the mandatory banner. SYNTHETIC — NOT CLINICALLY VALIDATED.
//   node core/bench/run.mjs --adapter rule_v2 [--split validation] [--mode clean|noisy_low|noisy_high] [--out /abs/dir] [--iterations 1000]
//   node core/bench/run.mjs --adapter local-command --enable-local-command --ack-synthetic-only --cmd /abs/path [--cmd-arg x]...   (disabled unless both flags are given)
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { loadDev } from '../dev/dev-data.mjs';
import { runBaseline } from '../eval/diverse-eval.mjs';
import { scoreSystem, criticalRates, CRITICAL_CLASSES } from '../eval/critical-errors.mjs';
import { runV2 } from '../components/v2/extract.mjs';
import { isSupportedLex } from '../components/v2/verifier.mjs';
import { createLocalCommandAdapter } from './local-command-adapter.mjs';
import { writeBenchReport, renderBenchMarkdown } from './report.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { CoreError, digestOf } from '../lib/util.mjs';

export const BENCH_VERSION = 'nexa-core-bench-v1';
export const ALLOWED_SPLITS = ['train', 'validation'];
export const BUILTIN = {
  baseline_v1: { id: 'baseline_v1', task: 'extraction', kind: 'rule_based_baseline', run: ({ turns }) => runBaseline(turns), supported: undefined },
  rule_v2: { id: 'rule_v2', task: 'extraction', kind: 'rule_based_baseline', run: ({ turns }) => runV2(turns), supported: isSupportedLex },
};
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** @param {{adapter:{id:string,task:string,kind:string,run:Function,supported?:Function}, split?:string, mode?:string, iterations?:number, seed?:string, hooks?:{latencies:number[], peakRssKb:number[]}}} o */
export function runBench({ adapter, split = 'validation', mode = 'clean', iterations = 1000, seed = 'nexa-s80-bench', hooks = { latencies: [], peakRssKb: [] } } = {}) {
  if (!ALLOWED_SPLITS.includes(split)) throw new CoreError('BENCH_SPLIT_FORBIDDEN', `bench runs only on ${ALLOWED_SPLITS.join('/')} (the held-out split is never benchmarked here)`);
  if (adapter.task !== 'extraction') throw new CoreError('BENCH_TASK_UNSUPPORTED', `task ${adapter.task}: only extraction adapters are scored by the built-in bench`);
  const D = loadDev(), records = D[split], lat = [];
  const system = (turns) => { const t0 = performance.now(), o = adapter.run({ turns, synthetic: true }); const ms = performance.now() - t0; lat.push(ms); return o; };
  const res = scoreSystem(records, D.goldById, { system, mode, supported: adapter.supported });
  const rates = criticalRates(res.rows, { iterations, seed });
  const report = { schema_version: BENCH_VERSION, banner: BANNER, status: 'NOT_CLINICALLY_VALIDATED', adapter: { id: adapter.id, kind: adapter.kind, model: adapter.model ?? null, model_version: adapter.model_version ?? null },
    dataset: { split, mode, records: records.length, ids_digest: digestOf(D.ids[split]), frozen_test_touched: false }, seed, iterations,
    primary_critical_error_rates: Object.fromEntries([...CRITICAL_CLASSES, 'silent_critical_omission', 'records_with_any_critical_error'].map((k) => [k, { rate: rates[k].rate, ci95: rates[k].ci95, numerator: rates[k].numerator, denominator: rates[k].denominator }])),
    secondary: { micro_f1: res.micro_f1, section_f1: Object.fromEntries(Object.entries(res.sections).filter(([, v]) => v.f1 !== undefined).map(([k, v]) => [k, v.f1])) },
    performance: { calls: lat.length, latency_ms: { mean: lat.reduce((a, b) => a + b, 0) / (lat.length || 1), p50: pct(lat, 0.5), p95: pct(lat, 0.95), max: Math.max(0, ...lat) },
      peak_rss_kb: hooks.peakRssKb.length ? Math.max(...hooks.peakRssKb) : Math.round(process.resourceUsage().maxRSS), peak_rss_source: hooks.peakRssKb.length ? 'adapter hook (/usr/bin/time wrapper)' : 'process.resourceUsage().maxRSS of the bench process (includes node itself)' },
    disclaimer: 'Synthetic data authored by the same author as the rule-based systems; not independent, not clinical. A good score here is NOT evidence of clinical performance.' };
  return report;
}

function parseArgs(argv) { const a = { cmdArgs: [] }; for (let i = 0; i < argv.length; i++) { const k = argv[i]; if (k === '--cmd-arg') a.cmdArgs.push(argv[++i]); else if (k.startsWith('--')) { const n = argv[i + 1]; if (n === undefined || n.startsWith('--')) a[k.slice(2)] = true; else a[k.slice(2)] = argv[++i]; } } return a; }
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = parseArgs(process.argv.slice(2)), hooks = { latencies: [], peakRssKb: [] };
  let adapter = BUILTIN[a.adapter];
  if (a.adapter === 'local-command') adapter = createLocalCommandAdapter({ enabled: a['enable-local-command'] === true, acknowledgeSyntheticOnly: a['ack-synthetic-only'] === true, command: a.cmd, args: a.cmdArgs, rssWrapper: a['rss-wrapper'] ?? null, onLatency: (ms) => hooks.latencies.push(ms), onPeakRss: (kb) => hooks.peakRssKb.push(kb) });
  if (!adapter) { process.stderr.write(`unknown adapter; builtin: ${Object.keys(BUILTIN).join(', ')}, local-command\n`); process.exit(2); }
  const rep = runBench({ adapter, split: a.split ?? 'validation', mode: a.mode ?? 'clean', iterations: Number(a.iterations ?? 1000), hooks });
  if (a.out) { const r = writeBenchReport(a.out, `bench-${adapter.id}-${rep.dataset.split}-${rep.dataset.mode}`, rep); process.stdout.write(JSON.stringify(r) + '\n'); } else process.stdout.write(renderBenchMarkdown(rep));
}
