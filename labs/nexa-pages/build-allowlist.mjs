// LAB (not wired to any workflow): builds a Pages artifact containing ONLY the allowlisted files, with a SHA-256 manifest.
// Usage: node labs/nexa-pages/build-allowlist.mjs [--out <dir>] [--allowlist <file>] [--verify]
// default = allowlist.phase1-conservative.txt (104 root assets); allowlist.phase2-minimal.txt = runtime closure (66 files, only after observed compatibility).
// The allowlist is the set of root files the app actually loads (index.html references only ./files at the repository root).
// NOTE: restricting what Pages serves does NOT make files in a PUBLIC repository private.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const args = process.argv.slice(2);
const out = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : join(root, 'dist-pages'));
const alIdx = args.indexOf('--allowlist');
const alFile = alIdx >= 0 ? resolve(args[alIdx + 1]) : join(here, 'allowlist.phase1-conservative.txt');
const list = readFileSync(alFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const sha = (b) => createHash('sha256').update(b).digest('hex');
const bad = list.filter((f) => f.includes('/') || f.includes('..') || f.startsWith('.') || /\.(sql|ps1|cmd|cjs|mjs)$/.test(f));
if (bad.length) { console.error('allowlist rejects:', bad); process.exit(2); }
if (new Set(list).size !== list.length) { console.error('duplicate entries'); process.exit(2); }
if (!args.includes('--verify')) { if (existsSync(out)) rmSync(out, { recursive: true }); mkdirSync(out, { recursive: true }); }
const files = {};
for (const f of list) {
  const src = join(root, f); if (!existsSync(src)) { console.error('missing from repo:', f); process.exit(3); }
  const b = readFileSync(src); files[f] = sha(b);
  if (!args.includes('--verify')) copyFileSync(src, join(out, f));
}
const manifest = { schema: 'nexa-pages-allowlist-manifest-v1', count: list.length, files, note: 'only allowlisted root files; no docs/labs/sql/tests' };
if (!args.includes('--verify')) { writeFileSync(join(out, 'PAGES-MANIFEST.json'), JSON.stringify(manifest, null, 1)); writeFileSync(join(out, '.nojekyll'), ''); }
// every shipped file must be in the allowlist, nothing else
if (!args.includes('--verify')) {
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [relative(out, p).split(sep).join('/')]; });
  const extra = walk(out).filter((p) => !list.includes(p) && !['PAGES-MANIFEST.json', '.nojekyll'].includes(p));
  if (extra.length) { console.error('unexpected files in artifact:', extra); process.exit(4); }
}
console.log(JSON.stringify({ ok: true, count: list.length, manifestDigest: sha(Buffer.from(JSON.stringify(manifest))), out: args.includes('--verify') ? null : out }));
