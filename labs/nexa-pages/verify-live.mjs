// READ-ONLY comparison of the PUBLIC site with a manifest (HTTP GET only; no writes anywhere). Usage:
//   node labs/nexa-pages/verify-live.mjs <PAGES-MANIFEST.json> [baseUrl]
// Use it before/after any Pages change and after a rollback: exit 0 only if every manifest file is served byte-identical.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const [manifestPath, base = 'https://plantonistae-create.github.io/IAprontuario/'] = process.argv.slice(2);
if (!manifestPath) { console.error('usage: verify-live.mjs <manifest.json> [baseUrl]'); process.exit(2); }
const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
let bad = 0; const mism = [];
for (const [f, h] of Object.entries(m.files)) {
  try {
    let r, buf;   // transient 5xx/429 from the public CDN are retried (3 attempts) before counting as a mismatch
    for (let t = 0; t < 3; t++) { r = await fetch(new URL(f, base), { redirect: 'follow' }); buf = Buffer.from(await r.arrayBuffer()); if (r.status < 500 && r.status !== 429) break; await new Promise((ok) => setTimeout(ok, 1500 * (t + 1))); }
    const got = createHash('sha256').update(buf).digest('hex');
    if (!r.ok || got !== h) { bad++; mism.push(`${f} http=${r.status}`); }
  } catch (e) { bad++; mism.push(`${f} ${e.message}`); }
}
console.log(JSON.stringify({ checked: Object.keys(m.files).length, mismatches: bad, sample: mism.slice(0, 5) }));
process.exit(bad ? 1 : 0);
