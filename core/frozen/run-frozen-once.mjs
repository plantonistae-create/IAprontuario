#!/usr/bin/env node
// THE ONLY MODULE ALLOWED TO READ THE FROZEN TEST SPLIT (tests/core/frozen.test.mjs enforces this by scanning every other core file).
// Runs the final evaluation of baseline(phase-2) and v2 on the frozen synthetic test split (71 records), prints and records the pinned digest, and REFUSES to run a second time
// unless `--unfreeze-reason "<text>"` is given (the reason is appended to the run log). Calibration/threshold come from TRAIN only (fitted here from train, never from test).
// SYNTHETIC — NOT CLINICALLY VALIDATED. Nothing here may be used for tuning; results are reported as measured.
//   node core/frozen/run-frozen-once.mjs [--unfreeze-reason "why"]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { loadDiverse } from '../fixtures/diverse/load.mjs';
import { verifyManifest, splitDigest } from '../dataset/diverse-splits.mjs';
import { loadDev } from '../dev/dev-data.mjs';
import { runBaseline, evaluateDiarization } from '../eval/diverse-eval.mjs';
import { scoreSystem, criticalRates, collectPoints, CRITICAL_CLASSES } from '../eval/critical-errors.mjs';
import { runV2 } from '../components/v2/extract.mjs';
import { diarize2 } from '../components/v2/diarize.mjs';
import { isSupportedLex } from '../components/v2/verifier.mjs';
import { fitCalibrator, chooseThreshold, coverageRisk } from '../components/v2/abstain.mjs';
import { createFakeAdapters } from '../components/adapters/fake.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { CoreError, digestOf } from '../lib/util.mjs';

export const PINNED_TEST_DIGEST = '653edf11110b36d9b5ec678be36bcf190950bbbd9892a1575deb9b083de31f0d';
const here = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_LOG = join(here, 'frozen-test-runs.json');
const slim = (rates) => Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, { rate: v.rate, ci95: v.ci95, n: `${v.numerator}/${v.denominator}` }]));

export function readLog(logPath = DEFAULT_LOG) { return existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')) : { schema_version: 'nexa-core-frozen-test-run-log-v1', banner: BANNER, runs: [] }; }

/** Token the OWNER passes (CLI: --authorize-protected-run) to run the REAL consumed split. The ordinary suite never has it; it uses an injected open fixture `source` instead. */
export const PROTECTED_RUN_AUTHORIZATION = 'owner-authorized-protected-run';
const readSplitManifest = () => JSON.parse(readFileSync(join(here, '..', 'fixtures', 'diverse', 'splits-manifest.json'), 'utf8'));
const realSource = () => { const D = loadDiverse(), M = readSplitManifest(); return { kind: 'protected', D, M, pinned: PINNED_TEST_DIGEST, verify: () => verifyManifest(M, D.records, digestOf(D.gold)) }; };
/** @param {{logPath?:string, unfreezeReason?:string|null, now?:Date, iterations?:number, source?:{kind:'open_fixture',D:object,M:object,pinned:string,verify?:Function}|null, authorization?:string|null}} o
 *  `source` = an OPEN development fixture (mechanism test). Without `source` the real protected split is used, and ONLY with PROTECTED_RUN_AUTHORIZATION; the check happens before anything is loaded. */
export function runFrozenOnce({ logPath = DEFAULT_LOG, unfreezeReason = null, now = new Date(), iterations = 1000, source = null, authorization = null } = {}) {
  if (source === null && authorization !== PROTECTED_RUN_AUTHORIZATION) throw new CoreError('FROZEN_ACCESS_NOT_AUTHORIZED', 'the protected consumed split can only be evaluated with the owner authorization; mechanism tests must inject an open fixture `source`');
  if (source !== null && source.kind !== 'open_fixture') throw new CoreError('FROZEN_SOURCE_NOT_OPEN_FIXTURE', 'an injected source must declare kind "open_fixture"');
  if (source !== null) {
    const { D, M, pinned } = source, protectedIds = new Set(readSplitManifest().splits.test);
    const suppliedIds = [...Object.values(M.splits).flat(), ...D.records.map((r) => r.record_id),
      ...(D.gold ?? []).map((g) => g.record_id), ...D.goldById.keys(), ...[...D.goldById.values()].map((g) => g.record_id)];
    if (pinned === PINNED_TEST_DIGEST || M.frozen_test_set.digest === PINNED_TEST_DIGEST || suppliedIds.some((id) => protectedIds.has(id)))
      throw new CoreError('FROZEN_ACCESS_NOT_AUTHORIZED', 'an open fixture cannot contain protected split ids or digest');
  }
  const log = readLog(logPath);
  if (log.runs.length && !unfreezeReason) throw new CoreError('FROZEN_TEST_ALREADY_RUN', `frozen test already evaluated ${log.runs.length} time(s); pass --unfreeze-reason "<why>" to run again (it is logged)`);
  if (unfreezeReason !== null && (typeof unfreezeReason !== 'string' || unfreezeReason.trim().length < 15)) throw new CoreError('UNFREEZE_REASON_TOO_SHORT', 'unfreeze reason must be at least 15 characters');
  const src = source ?? realSource(), { D, M, pinned } = src, ver = src.verify ? src.verify() : { ok: true, reasons: [] };
  const ids = new Set(M.splits.test), test = D.records.filter((r) => ids.has(r.record_id)), digest = splitDigest(D.records, M.splits.test);
  if (!ver.ok) throw new CoreError('FROZEN_MANIFEST_INVALID', ver.reasons.join(','));
  if (source !== null && digest === PINNED_TEST_DIGEST) throw new CoreError('FROZEN_ACCESS_NOT_AUTHORIZED', 'an open fixture cannot match the protected split digest');
  if (digest !== pinned || M.frozen_test_set.digest !== pinned) throw new CoreError('FROZEN_DIGEST_MISMATCH', `${digest} != pinned`);
  // Open fixtures supply their own training records; the corpus loader reads every split.
  const trainIds = new Set(M.splits.train ?? []);
  const dev = source === null ? loadDev() : { train: D.records.filter((r) => trainIds.has(r.record_id)), goldById: D.goldById };
  const trainPts = ['clean', 'noisy_low', 'noisy_high'].flatMap((m) => collectPoints(dev.train, dev.goldById, runV2, { mode: m })), cal = fitCalibrator(trainPts), tau = chooseThreshold(trainPts, cal, 0.02);
  const fake = createFakeAdapters().find((a) => a.component === 'diarization').run, res = { modes: {} };
  for (const mode of ['clean', 'noisy_low', 'noisy_high']) {
    const a = scoreSystem(test, D.goldById, { system: runBaseline, mode }), b = scoreSystem(test, D.goldById, { system: runV2, mode, supported: isSupportedLex });
    const pts = collectPoints(test, D.goldById, runV2, { mode });
    res.modes[mode] = { baseline: { micro_f1: a.micro_f1, rates: slim(criticalRates(a.rows, { iterations })) }, v2: { micro_f1: b.micro_f1, rates: slim(criticalRates(b.rows, { iterations })), section_f1: Object.fromEntries(Object.entries(b.sections).filter(([, v]) => v.f1 !== undefined).map(([k, v]) => [k, v.f1])) },
      abstention_at_train_tau: tau === null ? null : { tau, all: coverageRisk(pts, cal, [tau])[0], no_abstention_error_rate: pts.filter((p) => !p.correct).length / pts.length } };
  }
  const e2a = scoreSystem(test, D.goldById, { system: runBaseline, diarize: fake }), e2b = scoreSystem(test, D.goldById, { system: runV2, diarize: diarize2, supported: isSupportedLex });
  res.end_to_end_wrong_speaker = { baseline_fake_diarizer: e2a.errors.speaker_attribution, v2_diarizer: e2b.errors.speaker_attribution };
  res.diarization = { baseline_fake: evaluateDiarization(test, fake), v2: evaluateDiarization(test, diarize2) };
  const entry = { run_index: log.runs.length + 1, at: now.toISOString(), unfreeze_reason: unfreezeReason, test_split_digest: digest, pinned_digest_match: digest === pinned, source_kind: src.kind ?? 'open_fixture', records: test.length, critical_classes: CRITICAL_CLASSES, tau_chosen_on_train: tau, results: res };
  entry.results_digest = digestOf(res);
  log.runs.push(entry); writeFileSync(logPath, JSON.stringify(log, null, 1) + '\n');
  return entry;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--unfreeze-reason'), reason = i >= 0 ? process.argv[i + 1] ?? '' : null, auth = process.argv.includes('--authorize-protected-run') ? PROTECTED_RUN_AUTHORIZATION : null;
  try { const e = runFrozenOnce({ unfreezeReason: reason, authorization: auth }); process.stdout.write(`${BANNER}\nfrozen test digest: ${e.test_split_digest}\nrun ${e.run_index} recorded at ${e.at} (${e.records} records)\n${JSON.stringify(e.results, null, 1)}\n`); }
  catch (err) { process.stderr.write(`${err.code ?? 'ERROR'}: ${err.message}\n`); process.exit(3); }
}
