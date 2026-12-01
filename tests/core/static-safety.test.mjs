import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CORE } from './helpers.mjs';

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(CORE).filter((f) => f.endsWith('.mjs')), rel = (f) => relative(CORE, f);
const src = (f) => readFileSync(f, 'utf8');

test('core is offline: no network / process-spawn / env primitives in any module', () => {
  assert.ok(files.length >= 30);
  const banned = [/\bfetch\s*\(/, /node:(?:http|https|http2|net|tls|dgram|dns|child_process|worker_threads|cluster)\b/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\bprocess\.env\b/, /\bchild_process\b/, /\beval\s*\(/, /new Function\s*\(/];
  for (const f of files) for (const re of banned) { if (rel(f) === 'bench/local-command-adapter.mjs' && /child_process/.test(re.source)) continue; assert.ok(!re.test(src(f)), `${rel(f)} matches ${re}`); }
});
test('core has zero dependencies: only node: built-ins and relative imports', () => {
  for (const f of files) for (const m of src(f).matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]/g)) assert.ok(m[1].startsWith('node:') || m[1].startsWith('.'), `${rel(f)} imports ${m[1]}`);
  for (const f of files) assert.ok(!/\bimport\s*\(/.test(src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), `${rel(f)} uses dynamic import`);
});
test('filesystem writes exist only in the explicit writers (dataset pipeline, report writer, fixture generator)', () => {
  const allowed = new Set(['dataset/pipeline.mjs', 'eval/report.mjs', 'fixtures/generate.mjs', 'fixtures/diverse/generate-diverse.mjs', 'fixtures/diverse/build-manifest.mjs', 'bench/report.mjs', 'components/specs/build-specs.mjs', 'frozen/run-frozen-once.mjs']);
  for (const f of files) if (/\b(?:writeFileSync|mkdirSync|appendFileSync|rmSync|unlinkSync|renameSync|createWriteStream|copyFileSync)\b/.test(src(f))) assert.ok(allowed.has(rel(f)), `${rel(f)} writes to disk`);
});
test('core never references served files or CI configuration', () => {
  for (const f of files) { const s = src(f); assert.ok(!/index\.html|\.github|sw\.js|supabase/.test(s.replace(/\/\/.*$/gm, '')), rel(f)); }
});
test('every core module declares its offline/synthetic nature or is a pure data/schema module (README banner present)', () => {
  const readme = readFileSync(join(CORE, 'README.md'), 'utf8');
  assert.match(readme, /NOT A VALIDATED CLINICAL MODEL/); assert.match(readme, /SYNTHETIC — NOT CLINICALLY VALIDATED/);
});

test('S8.0: child_process is imported by exactly one module (the disabled-by-default local command adapter), never via a shell', () => {
  const users = files.filter((f) => /node:child_process/.test(src(f))).map(rel);
  assert.deepEqual(users, ['bench/local-command-adapter.mjs']);
  const a = src(join(CORE, 'bench', 'local-command-adapter.mjs'));
  assert.match(a, /shell: false/); assert.ok(!/execSync|execFile|shell: true/.test(a)); assert.match(a, /import \{ spawnSync \} from 'node:child_process'/); assert.match(a, /enabled !== true/);
});
