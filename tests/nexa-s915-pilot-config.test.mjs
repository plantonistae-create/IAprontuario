import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transform } from '../scripts/s915-make-pilot-config.mjs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64);
const cfg = (s) => s.match(/const APP_CONFIG=\{[^\n]*/)[0];
test('shipped default stays fully OFF with authorityScope pilot and no audio backup flag', () => {
  const c = cfg(html);
  assert.match(c, /assistAuthority:false,remotePreservation:false,authorityScope:'pilot'/); assert.match(c, /vaultPilot:\{enabled:false,ownerIdHashes:\[\]\}/); assert.match(c, /vaultTimesliceMs:10000/); assert.doesNotMatch(c, /remoteAudioBackup:true/);
});
test('generator: restricted pilot config for exactly the given hashes; timeslice and the rest untouched; never audio; never global scope', () => {
  const out = transform(html, [H1, H2.toUpperCase(), H1]); const c = cfg(out);
  assert.match(c, /assistAuthority:true,remotePreservation:true,authorityScope:'pilot',remoteAudioBackup:false,/);
  assert.match(c, new RegExp(`vaultPilot:\\{enabled:true,ownerIdHashes:\\["${H1}","${H2}"\\]\\}`));
  assert.match(c, /vaultTimesliceMs:10000/); assert.doesNotMatch(c, /authorityScope:'all'|remoteAudioBackup:true/);
  assert.equal(out.length - html.length, (cfg(out).length - cfg(html).length), 'only the APP_CONFIG line changed');
});
test('generator refuses unsafe input', () => {
  for (const bad of [[], undefined, ['xyz'], [H1.slice(1)], Array.from({ length: 21 }, (_, i) => String(i).padStart(64, '0'))]) assert.throws(() => transform(html, bad));
  assert.throws(() => transform(transform(html, [H1]), [H2]), /CONFIG_NOT_IN_SHIPPED_DEFAULT_STATE/, 'cannot be applied twice / over a modified config');
});
