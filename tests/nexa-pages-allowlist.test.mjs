import test from 'node:test'; import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process'; import { readFileSync, readdirSync, mkdtempSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path'; import { tmpdir } from 'node:os'; import { createHash } from 'node:crypto';
const root = new URL('..', import.meta.url).pathname, lab = join(root, 'labs/nexa-pages');
const build = (out, extra = []) => JSON.parse(execFileSync(process.execPath, [join(lab, 'build-allowlist.mjs'), '--out', out, ...extra], { encoding: 'utf8' }));
const sha = (b) => createHash('sha256').update(b).digest('hex');
test('phase-1 default: exactly the 104 conservative root assets, reproducible, byte-identical to the repository', () => {
  const a = mkdtempSync(join(tmpdir(), 'pg1-')), b = mkdtempSync(join(tmpdir(), 'pg2-'));
  const r1 = build(a), r2 = build(b);
  assert.equal(r1.count, 104); assert.equal(r1.manifestDigest, r2.manifestDigest, 'reproducible build');
  const man = JSON.parse(readFileSync(join(a, 'PAGES-MANIFEST.json'), 'utf8'));
  for (const [f, h] of Object.entries(man.files)) assert.equal(sha(readFileSync(join(a, f))), sha(readFileSync(join(root, f))), f);
  const shipped = readdirSync(a).filter((n) => !['PAGES-MANIFEST.json', '.nojekyll'].includes(n)).sort();
  assert.deepEqual(shipped, Object.keys(man.files).sort()); assert.ok(shipped.every((n) => statSync(join(a, n)).isFile()), 'no subdirectories');
  for (const forbidden of ['docs', 'supabase', 'labs', 'tests', 'core', 'preservation', 'scripts', '.github']) assert.ok(!existsSync(join(a, forbidden)), forbidden + ' must not be served');
});
test('phase-2 minimal list is a strict subset of phase 1 and contains index.html, sw.js and the manifest', () => {
  const p1 = new Set(readFileSync(join(lab, 'allowlist.phase1-conservative.txt'), 'utf8').split('\n').filter(Boolean));
  const p2 = readFileSync(join(lab, 'allowlist.phase2-minimal.txt'), 'utf8').split('\n').filter(Boolean);
  assert.ok(p2.every((f) => p1.has(f))); assert.ok(p2.length < p1.size); for (const f of ['index.html', 'sw.js', 'manifest.webmanifest']) assert.ok(p2.includes(f), f);
});
test('builder refuses unsafe allowlists (subdirectory, sql, dotfile, duplicate)', () => {
  const bad = mkdtempSync(join(tmpdir(), 'pgbad-')); const w = (n, c) => { const p = join(bad, n); execFileSync('bash', ['-c', `printf '%s' "$1" > "$2"`, '_', c, p]); return p; };
  for (const [name, content] of [['sub.txt', 'docs/x.md\n'], ['sql.txt', 'a.sql\n'], ['dot.txt', '.env\n'], ['dup.txt', 'index.html\nindex.html\n']]) {
    assert.throws(() => execFileSync(process.execPath, [join(lab, 'build-allowlist.mjs'), '--out', join(bad, 'o'), '--allowlist', w(name, content)], { stdio: 'pipe' }), name);
  }
});
test('the publication workflow stays INERT: candidate lives under labs/, not .github/workflows', () => {
  assert.ok(existsSync(join(lab, 'pages-allowlist.workflow.CANDIDATE.yml'))); assert.ok(!readdirSync(join(root, '.github/workflows')).some((f) => /allowlist/i.test(f)));
});
