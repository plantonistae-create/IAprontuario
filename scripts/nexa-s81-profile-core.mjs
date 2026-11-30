#!/usr/bin/env node
// Profiles only synthetic development cases in separate Node processes for each revision.
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const modes = ['clean', 'low', 'high'];
const hash = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const percentile = (values, q) => {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.ceil(ordered.length * q) - 1];
};

async function runtime(root) {
  const load = (file) => import(pathToFileURL(join(root, file)));
  const [{ loadDev }, { runV2 }, { generateRecord, radar, verifyRecord }, { verifyOutput }] = await Promise.all([
    load('dev/dev-data.mjs'), load('components/v2/extract.mjs'),
    load('components/v2/record.mjs'), load('components/v2/verifier.mjs'),
  ]);
  const data = loadDev();
  const turns = (record, mode) => mode === 'clean' ? record.turns : data.goldById.get(record.record_id).noisy[mode];
  function run(input) {
    const source = input.map((turn) => turn.text).join(' ');
    const extracted = runV2(input);
    const note = generateRecord(extracted);
    return [extracted, note, radar(extracted), verifyOutput(extracted, source), verifyRecord(note, source)];
  }
  return { data, turns, run };
}

function measure(run, inputs, rounds) {
  // Warm up before timing; hash the final round outside the timed interval.
  for (const input of inputs) run(input);
  const latencies = [];
  let rssBytes = process.memoryUsage.rss();
  let outputs;
  for (let i = 0; i < rounds; i++) {
    outputs = inputs.map((input) => {
      const start = performance.now();
      const result = run(input);
      latencies.push(performance.now() - start);
      return result;
    });
    rssBytes = Math.max(rssBytes, process.memoryUsage.rss());
  }
  return { latencies, sampled_rss_bytes: rssBytes, output_sha256: hash(outputs) };
}

async function launch({ root, rounds, repetitions }) {
  const { data, turns, run } = await runtime(root);
  const inputs = Array.from({ length: 10 }, (_, i) => {
    const original = turns(data.validation[i], 'high');
    return Array.from({ length: repetitions }, () => original).flat();
  });
  return measure(run, inputs, rounds);
}

function worker(options) {
  const process = new Worker(new URL(import.meta.url), { workerData: options });
  return new Promise((resolve, reject) => {
    process.once('message', resolve);
    process.once('error', reject);
    process.once('exit', (code) => { if (code) reject(new Error('WORKER_EXIT_' + code)); });
  });
}

if (!isMainThread) {
  parentPort.postMessage(await launch(workerData));
} else {
  const { values } = parseArgs({ options: {
    core: { type: 'string', default: 'core' },
    mode: { type: 'string', default: 'sequential' },
    rounds: { type: 'string', default: '12' },
    repetitions: { type: 'string', default: '12' },
  } });
  const root = resolve(values.core);
  const rounds = Number(values.rounds);
  const repetitions = Number(values.repetitions);
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > 100 ||
      !Number.isInteger(repetitions) || repetitions < 1 || repetitions > 30) {
    throw new Error('PROFILE_RANGE_INVALID');
  }
  if (values.mode === 'equivalence') {
    const { data, turns, run } = await runtime(root);
    const matrix = [...data.train, ...data.validation].flatMap((r) => modes.map((mode) => run(turns(r, mode))));
    console.log(JSON.stringify({ mode: values.mode, records: data.train.length + data.validation.length, outputs: matrix.length, output_sha256: hash(matrix) }));
  } else {
    const jobs = { root, rounds, repetitions };
    const concurrency = values.mode === 'parallel' ? 2 : 1;
    if (values.mode !== 'parallel' && values.mode !== 'sequential') throw new Error('PROFILE_MODE_INVALID');
    const cpu0 = process.cpuUsage();
    const t0 = performance.now();
    const results = await (concurrency === 2 ? Promise.all([worker(jobs), worker(jobs)]) : Promise.all([launch(jobs)]));
    const wallMs = performance.now() - t0;
    const cpu = process.cpuUsage(cpu0);
    const latencies = results.flatMap((r) => r.latencies);
    console.log(JSON.stringify({
      status: 'SYNTHETIC_NOT_CLINICALLY_VALIDATED', mode: values.mode, node: process.version,
      concurrency, consecutive_visits_per_round: 10, rounds, transcript_repetitions: repetitions,
      timed_visits: latencies.length, wall_ms_including_setup: wallMs,
      process_cpu_ms_including_setup: (cpu.user + cpu.system) / 1000,
      latency_p50_ms: percentile(latencies, 0.50), latency_p95_ms: percentile(latencies, 0.95),
      process_sampled_rss_bytes: Math.max(...results.map((r) => r.sampled_rss_bytes)),
      output_sha256: results.map((r) => r.output_sha256),
    }));
  }
}
