// S7.3 — static guards for the Windows desktop homologation executor (cannot run PowerShell on macOS: these tests check what the script is ALLOWED to do, not that it runs on Windows).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const d = new URL('../labs/nexa-s73/', import.meta.url), rd = f => readFileSync(new URL(f, d), 'utf8'), sha = b => createHash('sha256').update(b).digest('hex');
const ps = rd('Run-NEXA-S73.ps1'), html = rd('windows-selftest.html'), man = JSON.parse(rd('S73-MANIFEST.json'));
test('manifest pins the served files (selftest html + unchanged V5.23 vault)', () => {
  assert.equal(man.files['windows-selftest.html'], sha(readFileSync(new URL('windows-selftest.html', d))));
  assert.equal(man.files['nexa-audio-checkpoint-p0.js'], sha(readFileSync(new URL('../../nexa-audio-checkpoint-p0.js', d))));
});
test('executor is loopback-only and read-only on the machine', () => {
  assert.match(ps, /Prefixes\.Add\("http:\/\/127\.0\.0\.1:\$Port\/"\)/); assert.ok(!/0\.0\.0\.0|localhost|\+:\$Port|\*:\$Port/.test(ps), 'no wildcard/LAN bind');
  for (const bad of ['Invoke-WebRequest', 'Invoke-RestMethod', 'curl', 'wget', 'Net.WebClient', 'Set-ItemProperty', 'New-ItemProperty', 'Remove-ItemProperty', 'New-Item -Path HK', 'Set-ExecutionPolicy', '-Verb RunAs', 'taskkill', 'Stop-Service', 'Start-BitsTransfer', 'netsh', 'Add-MpPreference', 'schtasks', 'reg add', 'reg delete'])
    assert.ok(!ps.includes(bad), 'forbidden: ' + bad);
  assert.equal((ps.match(/Stop-Process/g) || []).length, 1, 'Stop-Process only inside KillProfile'); assert.match(ps, /function KillProfile\(\$prof\)\{ foreach\(\$pr in \(ProfileProcs \$prof\)\)\{ Stop-Process -Id \$pr\.ProcessId/);
  assert.match(ps, /\$_\.CommandLine\.Contains\(\$prof\)/); assert.equal((ps.match(/user32\.dll,LockWorkStation/g) || []).length, 1); assert.match(ps, /Read-Host "\[\$b\] 3\/4[^\n]*ENTER para BLOQUEAR/, 'lock needs an explicit ENTER');
  assert.match(ps, /Get-FileHash -Algorithm SHA256/); assert.match(ps, /--user-data-dir="'\+\$prof\+'"/, 'isolated, quoted temp profile (paths with spaces)');
});
test('page: no external origin, no network except loopback, writes only the synthetic vault', () => {
  const urls = [...html.matchAll(/https?:\/\/[^\s'"<>)]+/g)].map(m => m[0]);
  assert.ok(urls.every(u => u.startsWith('http://127.0.0.1')), 'external URL: ' + urls.join(','));
  assert.ok(!/localStorage\.setItem\([^)]*(token|password|key)/i.test(html)); assert.match(html, /synthetic:true/);
  for (const id of ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'M01', 'M02', 'M03', 'M04']) assert.ok(html.includes("'" + id + "'"), 'missing test ' + id);
});
test('honesty: untested manual evidence defaults to NOT_RUN, never PASS', () => {
  assert.match(html, /bloqueio NÃO observado/); assert.match(html, /nenhum evento offline observado — teste NÃO executado de fato/); assert.match(html, /Audibilidade só vale com a confirmação humana/);
});
