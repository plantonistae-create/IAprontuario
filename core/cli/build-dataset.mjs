#!/usr/bin/env node
// CLI: build a dataset from a JSONL of SYNTHETIC records. Offline. Refuses paths outside os.tmpdir() unless --allow-path.
// Non-synthetic input is refused unless --authorized-manifest validates (fail-closed). Structural validation is NOT proof of authority.
import { readFileSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, relative, isAbsolute, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CoreError, parseJsonl } from '../lib/util.mjs';
import { buildDataset, writeDataset, SPLIT_PURPOSE } from '../dataset/pipeline.mjs';
import { issueSyntheticGrants } from '../dataset/rights-gate.mjs';
import { validateAuthorizedManifest } from '../schemas/authorized-manifest.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { TASKS } from '../schemas/rights-grant.mjs';

/** Resolve through symlinks (nearest existing ancestor) so `..` and symlink escapes cannot leave the allowed root. */
export function realResolve(p) {
  let cur = resolve(p); const tail = [];
  while (!existsSync(cur)) { tail.unshift(basename(cur)); const up = dirname(cur); if (up === cur) break; cur = up; }
  return resolve(realpathSync(cur), ...tail);
}
export function assertPathAllowed(p, { allowPath = false, root = tmpdir() } = {}) {
  const real = realResolve(p);
  if (allowPath) return real;
  const rel = relative(realpathSync(root), real);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new CoreError('PATH_OUTSIDE_TMPDIR', `path escapes ${root}; pass --allow-path to override`);
  return real;
}

function parseArgs(argv) {
  const o = { flags: new Set(), kv: {} }, KV = new Set(['input', 'out', 'seed', 'salt', 'task', 'grants', 'authorized-manifest', 'now', 'dataset-version', 'threshold']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]; if (!a.startsWith('--')) throw new CoreError('USAGE', `unexpected argument ${a}`);
    const k = a.slice(2);
    if (KV.has(k)) { if (i + 1 >= argv.length) throw new CoreError('USAGE', `--${k} needs a value`); o.kv[k] = argv[++i]; }
    else if (k === 'allow-path') o.flags.add(k); else throw new CoreError('USAGE', `unknown option ${a}`);
  }
  return o;
}

/** @returns {number} exit code: 0 ok, 2 usage, 3 refusal */
export function main(argv, { stdout = (s) => process.stdout.write(s), stderr = (s) => process.stderr.write(s), tmp = tmpdir() } = {}) {
  try {
    const { flags, kv } = parseArgs(argv);
    for (const k of ['input', 'out', 'seed', 'salt']) if (!kv[k]) throw new CoreError('USAGE', `--${k} is required`);
    const task = kv.task ?? 'structuring'; if (!TASKS.includes(task)) throw new CoreError('USAGE', `unknown task ${task}`);
    const allowPath = flags.has('allow-path');
    const inPath = assertPathAllowed(kv.input, { allowPath, root: tmp }), outPath = assertPathAllowed(kv.out, { allowPath, root: tmp });
    const now = kv.now ? new Date(kv.now) : new Date(); if (!Number.isFinite(now.getTime())) throw new CoreError('USAGE', 'invalid --now');
    const inputBytes = readFileSync(inPath), records = parseJsonl(inputBytes.toString('utf8'));
    if (!records.length) throw new CoreError('INPUT_EMPTY');
    const allSynthetic = records.every((r) => r && r.synthetic === true && r.source_policy === 'synthetic');
    const purposes = [...new Set(Object.values(SPLIT_PURPOSE))];
    let grants;
    if (!allSynthetic) {
      if (!kv['authorized-manifest']) throw new CoreError('NON_SYNTHETIC_REFUSED', 'input contains records not flagged synthetic:true; refusing without --authorized-manifest');
      let manifest; try { manifest = JSON.parse(readFileSync(assertPathAllowed(kv['authorized-manifest'], { allowPath, root: tmp }), 'utf8')); } catch (e) { if (e instanceof CoreError) throw e; throw new CoreError('AUTH_MANIFEST_UNREADABLE'); }
      const v = validateAuthorizedManifest(manifest, { inputBytes, recordCount: records.length, purposes, task, now });
      if (!v.ok) throw new CoreError('AUTH_MANIFEST_REJECTED', v.reasons.join(','));
      if (!kv.grants) throw new CoreError('GRANTS_REQUIRED', 'non-synthetic input needs an explicit --grants JSONL; grants are never auto-issued');
    }
    if (kv.grants) grants = parseJsonl(readFileSync(assertPathAllowed(kv.grants, { allowPath, root: tmp }), 'utf8'));
    else grants = issueSyntheticGrants(records.filter((r) => r && typeof r === 'object'), { task, purposes, now });
    const result = buildDataset(records, { seed: kv.seed, salt: kv.salt, task, grants, now, datasetVersion: kv['dataset-version'] ?? 'dev', requireSynthetic: allSynthetic, threshold: kv.threshold ? Number(kv.threshold) : 0.8, generatedAt: kv.now ? now.toISOString() : null });
    const manifest = writeDataset(outPath, result);
    stdout(`${BANNER}\nwrote ${manifest.files.length} files to ${outPath}\nrecords in=${result.quality.records_in} out=${result.quality.records_out} quarantined=${JSON.stringify(result.quality.quarantined)}\noverall_digest=${manifest.overall_digest}\n`);
    if (kv['authorized-manifest']) stdout('NOTE: authorization manifest was validated structurally only; offline code cannot prove authority.\n');
    return 0;
  } catch (e) {
    if (e instanceof CoreError) { stderr(`REFUSED ${e.code}: ${e.message}\n`); return e.code === 'USAGE' ? 2 : 3; }
    stderr(`ERROR ${e?.message}\n`); return 3;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
