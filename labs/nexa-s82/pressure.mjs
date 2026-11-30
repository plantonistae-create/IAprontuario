// Bounded worker heap pressure only. No global memory-pressure changes.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { memoryUsage, cpuUsage } from 'node:process';
import { performance } from 'node:perf_hooks';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const quantile = (rows, p) => [...rows].sort((a, b) => a - b).at(Math.ceil(rows.length * p) - 1);
const mean = (rows) => rows.reduce((a, b) => a + b, 0) / rows.length;

async function work({ root, rounds }) {
  const imp = (name) => import(pathToFileURL(resolve(root, name)));
  const [{ loadDev }, { runV2 }, { generateRecord, radar, verifyRecord }, { verifyOutput }] = await Promise.all([
    imp('dev/dev-data.mjs'), imp('components/v2/extract.mjs'), imp('components/v2/record.mjs'), imp('components/v2/verifier.mjs'),
  ]);
  const D = loadDev();
  const fixed = D.validation.slice(0, 10).map((r) => {
    const sample = D.goldById.get(r.record_id).noisy.high;
    const turns = Array.from({ length: 16 }, () => sample).flat();
    return { turns, source: turns.map((t) => t.text).join(' ') };
  });
  // Keep 20 MiB of JS numeric slots live per isolate under a 64 MiB generation limit.
  const pressure = Array.from({ length: 2_621_440 }, (_, i) => i + 0.1234567);
  function run({ turns, source }) {
    const facts = runV2(turns);
    const note = generateRecord(facts);
    return [facts, note, radar(facts), verifyOutput(facts, source), verifyRecord(note, source)];
  }
  fixed.forEach(run);
  const rss = [], heap = [], lat = [];
  let outputs;
  for (let round = 0; round < rounds; round++) {
    outputs = fixed.map((item) => {
      const t = performance.now();
      const out = run(item);
      lat.push(performance.now() - t);
      return out;
    });
    const sample = memoryUsage();
    rss.push(sample.rss); heap.push(sample.heapUsed);
  }
  return { rss, heap, lat, sentinel: pressure.at(-1), digest: createHash('sha256').update(JSON.stringify(outputs)).digest('hex') };
}

function spawn(data) {
  const worker = new Worker(new URL(import.meta.url), { workerData: data, resourceLimits: { maxOldGenerationSizeMb: 64 } });
  return new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => { if (code) reject(Error('WORKER_EXIT_' + code)); });
  });
}

if (isMainThread) {
  const root = resolve(process.argv[2] ?? 'core'), rounds = Number(process.argv[3] ?? 70);
  if (!Number.isInteger(rounds) || rounds < 10 || rounds > 150) throw Error('PRESSURE_ROUNDS_INVALID');
  const cpu = cpuUsage(), t = performance.now();
  const results = await Promise.all([spawn({ root, rounds }), spawn({ root, rounds })]);
  const wall = (performance.now() - t) / 1000;
  const elapsed = cpuUsage(cpu), samples = (kind) => results.flatMap((r) => r[kind]), lat = samples('lat');
  console.log(JSON.stringify({
    workers: 2, heap_cap_mib_per_worker: 64, live_numeric_slots_per_worker: 2_621_440, rounds,
    visits: lat.length, wall_seconds_including_setup: wall, cpu_seconds: (elapsed.user + elapsed.system) / 1e6,
    visits_per_second_including_setup: lat.length / wall,
    latency_ms: { p50: quantile(lat, .50), p95: quantile(lat, .95), p99: quantile(lat, .99) },
    process_rss_sampled_bytes: { mean: mean(samples('rss')), max: Math.max(...samples('rss')) },
    isolate_heap_used_sampled_bytes: { mean: mean(samples('heap')), max: Math.max(...samples('heap')) },
    output_sha256: results.map((r) => r.digest),
  }));
} else {
  parentPort.postMessage(await work(workerData));
}
