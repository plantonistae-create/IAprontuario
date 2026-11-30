import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'preservation');
const files = (d = root) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith('.mjs') ? [join(d, e.name)] : []));
const ALLOWED = new Set(['node:crypto', 'node:fs', 'node:os', 'node:path', 'node:url', 'node:assert/strict']);

test('preservation code is offline: only allow-listed node built-ins and relative imports', () => {
  assert.ok(files().length >= 12);
  for (const f of files()) for (const m of readFileSync(f, 'utf8').matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) assert.ok(m[1].startsWith('.') || ALLOWED.has(m[1]), `${f}: ${m[1]}`);
});
test('no network, process-spawn, env, wall-clock-driven logic or eval in the engine (sim CLI excluded from the Date.now rule)', () => {
  for (const f of files()) {
    const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
    for (const bad of [/\bfetch\s*\(/, /XMLHttpRequest/, /WebSocket/, /node:(http|https|net|dns|tls|child_process|worker_threads|vm)/, /\beval\s*\(/, /new Function/, /process\.env/, /Math\.random/]) assert.ok(!bad.test(src), `${f}: ${bad}`);
    if (!f.endsWith('scenarios.mjs')) assert.ok(!/Date\.now|new Date\(\)/.test(src), `${f}: wall clock`);
  }
});
test('no real endpoints, keys or hosted-service names are hard-coded', () => {
  for (const f of files()) { const src = readFileSync(f, 'utf8'); assert.ok(!/https?:\/\//.test(src), f); assert.ok(!/AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|supabase\.co|amazonaws\.com/.test(src), f); }
});
