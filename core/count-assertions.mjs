// Preload helper (node --import): counts assertion calls actually executed by each test process and prints one line per process to stderr.
// Usage: core/run-tests.sh --count   (reports executed assertions; each loop iteration counts).
import assert from 'node:assert/strict';
let n = 0;
for (const k of Object.keys(assert)) {
  if (typeof assert[k] !== 'function' || k === 'AssertionError' || k === 'strict' || k === 'CallTracker') continue;
  const orig = assert[k];
  assert[k] = function (...a) { n++; return orig.apply(this, a); };
}
process.on('exit', () => process.stderr.write(`ASSERTIONS ${n}\n`));
