// Local-model adapter interface: runs a USER-PROVIDED command (e.g. a llama.cpp / whisper.cpp wrapper) per input, JSON over stdin/stdout, with latency and peak-RSS hooks.
// DISABLED BY DEFAULT and fail-closed: construction throws unless `enabled === true` AND `acknowledgeSyntheticOnly === true`. This repo ships NO such command and downloads NO model.
// The bench only ever feeds SYNTHETIC records; the command itself is outside this repository's control and outside its safety review (see docs).
// This is the ONLY core module allowed to import node:child_process (enforced by tests/core/static-safety.test.mjs). No shell is used (argv array, shell:false).
import { spawnSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { CoreError } from '../lib/util.mjs';

/** Parse peak RSS (KB) from `/usr/bin/time -l` (macOS, bytes) or `-v` (GNU, KB) stderr. @returns {number|null} */
export function parsePeakRssKb(stderr, style) {
  if (style === 'time-l') { const m = /(\d+)\s+maximum resident set size/.exec(stderr); return m ? Math.round(Number(m[1]) / 1024) : null; }
  if (style === 'time-v') { const m = /Maximum resident set size \(kbytes\):\s*(\d+)/.exec(stderr); return m ? Number(m[1]) : null; }
  return null;
}
/**
 * @param {{enabled?:boolean, acknowledgeSyntheticOnly?:boolean, command:string, args?:string[], timeoutMs?:number, rssWrapper?:'time-l'|'time-v'|null,
 *          onLatency?:(ms:number)=>void, onPeakRss?:(kb:number)=>void, id?:string, task?:string}} o
 */
export function createLocalCommandAdapter(o = {}) {
  if (o.enabled !== true) throw new CoreError('LOCAL_COMMAND_DISABLED', 'local command adapter is disabled by default (pass enabled:true explicitly)');
  if (o.acknowledgeSyntheticOnly !== true) throw new CoreError('LOCAL_COMMAND_NEEDS_SYNTHETIC_ACK', 'acknowledgeSyntheticOnly:true required: only synthetic data may be sent to a local command');
  if (typeof o.command !== 'string' || !isAbsolute(o.command)) throw new CoreError('LOCAL_COMMAND_PATH_INVALID', 'command must be an absolute path (no PATH lookup, no shell)');
  const args = o.args ?? [], timeout = o.timeoutMs ?? 120000, wrap = o.rssWrapper ?? null;
  if (!args.every((a) => typeof a === 'string')) throw new CoreError('LOCAL_COMMAND_ARGS_INVALID');
  return {
    id: o.id ?? 'local.command', task: o.task ?? 'extraction', kind: 'local_model_command', provider: 'user-provided-command', model: o.command, model_version: 'UNVERIFIED', pipeline_version: 's80-bench-v1',
    run(input) {
      if (input?.synthetic === false) throw new CoreError('LOCAL_COMMAND_NON_SYNTHETIC_INPUT');
      const [bin, argv] = wrap === 'time-l' ? ['/usr/bin/time', ['-l', o.command, ...args]] : wrap === 'time-v' ? ['/usr/bin/time', ['-v', o.command, ...args]] : [o.command, args];
      const t0 = performance.now(), r = spawnSync(bin, argv, { input: JSON.stringify(input), encoding: 'utf8', timeout, shell: false, maxBuffer: 64 * 1024 * 1024 });
      const ms = performance.now() - t0; o.onLatency?.(ms);
      if (r.error) throw new CoreError('LOCAL_COMMAND_FAILED', String(r.error.code ?? r.error.message));
      if (r.status !== 0) throw new CoreError('LOCAL_COMMAND_NONZERO_EXIT', `exit ${r.status}`);
      const kb = parsePeakRssKb(r.stderr ?? '', wrap); if (kb !== null) o.onPeakRss?.(kb);
      try { return JSON.parse(r.stdout); } catch { throw new CoreError('LOCAL_COMMAND_BAD_JSON'); }
    },
  };
}
