// S7.9 — static + node-side guards for the consolidated Windows package (cannot run PowerShell/Windows here: these tests check what the scripts are ALLOWED to do and that the browser-side logic is wired; real browser runs are labs/nexa-s73/run-mac-playwright.cjs, EMULATED).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, existsSync, mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { createRequire } from 'node:module'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const require = createRequire(import.meta.url);
const d = new URL('../labs/nexa-s73/', import.meta.url), rd = f => readFileSync(new URL(f, d), 'utf8'), sha = b => createHash('sha256').update(b).digest('hex');
const ps = rd('Run-NEXA-S73.ps1'), html = rd('windows-selftest.html'), man = JSON.parse(rd('S73-MANIFEST.json')), readme = rd('README_PT.txt'), srv = rd('serve-selftest.cjs');
const B = require('../labs/nexa-s73/build-package.cjs');
test('manifest pins EVERY shipped file (not only html + vault) and matches the sources', () => {
  assert.deepEqual(Object.keys(man.files), [...Object.keys(man.files)].sort());
  assert.deepEqual(Object.keys(man.files), B.SHIPPED.map(x => x[0]).sort());
  for (const [n, dir] of B.SHIPPED) assert.equal(man.files[n], sha(readFileSync(join(dir, n))), n);
  for (const must of ['Run-NEXA-S73.ps1', 'RUN-NEXA-S73.cmd', 'README_PT.txt', 'serve-selftest.cjs', 'windows-selftest.html', 'report-tools.js', 'nexa-audio-checkpoint-p0.js']) assert.ok(man.files[must], must);
});
test('build is deterministic and the committed manifest is current', () => {
  const a = B.build(), b = B.build(); assert.equal(a.manifest, b.manifest); assert.equal(a.packageHash, b.packageHash); assert.equal(a.manifest, rd('S73-MANIFEST.json'), 'stale manifest: run node labs/nexa-s73/build-package.cjs');
  assert.ok(!a.manifest.includes('\r') && a.manifest.endsWith('}\n'));
});
test('package layout: manifest verification passes for a built flat folder and FAILS if any shipped file is altered', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'nexa-s79-pkg-')); try {
    for (const [n, dir] of B.SHIPPED) cpSync(join(dir, n), join(tmp, n)); cpSync(new URL('S73-MANIFEST.json', d), join(tmp, 'S73-MANIFEST.json'));
    const { verifyManifest } = require('../labs/nexa-s73/serve-selftest.cjs'); assert.doesNotThrow(() => verifyManifest(tmp));
    writeFileSync(join(tmp, 'README_PT.txt'), 'tampered'); assert.throws(() => verifyManifest(tmp), /README_PT\.txt/);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
test('executor verifies every manifest entry, missing files and strays, and prints the package hash', () => {
  assert.match(ps, /foreach\(\$f in \$manifest\.files\.PSObject\.Properties\)/); assert.match(ps, /\(ausente\)/); assert.match(ps, /Get-FileHash -Algorithm SHA256 -LiteralPath \$manifestPath/); assert.match(ps, /Get-ChildItem -LiteralPath \$PSScriptRoot -File/);
  assert.ok(!/\$served=@\{[^}]*windows-selftest\.html[^}]*\}\s*\n[^\n]*\$manifest/.test(ps)); assert.match(ps, /\$served=@\{'\/'='windows-selftest\.html';'\/nexa-audio-checkpoint-p0\.js'=[^}]*'\/report-tools\.js'='report-tools\.js'\}/);
});
test('executor is loopback-only and read-only on the machine', () => {
  assert.match(ps, /Prefixes\.Add\("http:\/\/127\.0\.0\.1:\$Port\/"\)/); assert.ok(!/0\.0\.0\.0|localhost|\+:\$Port|\*:\$Port/.test(ps), 'no wildcard/LAN bind');
  for (const bad of ['Invoke-WebRequest', 'Invoke-RestMethod', 'curl', 'wget', 'Net.WebClient', 'Set-ItemProperty', 'New-ItemProperty', 'Remove-ItemProperty', 'New-Item -Path HK', 'Set-ExecutionPolicy', '-Verb RunAs', 'taskkill', 'Stop-Service', 'Start-BitsTransfer', 'netsh', 'Add-MpPreference', 'schtasks', 'reg add', 'reg delete', 'Restart-Computer', 'Stop-Computer', 'shutdown', 'SetSuspendState', 'powercfg', 'Add-Type', 'RunOnce', 'Register-ScheduledTask'])
    assert.ok(!ps.includes(bad), 'forbidden: ' + bad);
  assert.equal((ps.match(/Stop-Process/g) || []).length, 1, 'Stop-Process only inside KillProfile'); assert.match(ps, /function KillProfile\(\$prof\)\{ foreach\(\$pr in \(ProfileProcs \$prof\)\)\{ Stop-Process -Id \$pr\.ProcessId/);
  assert.match(ps, /\$_\.CommandLine\.Contains\(\$prof\)/); assert.equal((ps.match(/user32\.dll,LockWorkStation/g) || []).length, 1); assert.match(ps, /Read-Host "\[\$b\] 3\/5[^\n]*ENTER para BLOQUEAR/, 'lock needs an explicit ENTER');
  assert.match(ps, /--user-data-dir="'\+\$prof\+'"/, 'isolated, quoted temp profile (paths with spaces)');
});
test('suspend/resume and restart are manual: the script only asks the human, never sleeps/reboots', () => {
  assert.match(ps, /NAO suspende o computador/); assert.match(ps, /Read-Host "Pressione ENTER \(e depois suspenda o computador\)"/); assert.match(ps, /'\?phase=sleep'/);
  assert.match(ps, /reinicie o computador voce mesmo/); assert.match(ps, /RUN-NEXA-S73\.cmd -Resume/); assert.match(ps, /\[switch\]\$Resume/); assert.match(ps, /\[switch\]\$PrepareReboot/); assert.match(ps, /'\?resume=restart'/);
  assert.match(ps, /Join-Path \$env:TEMP 'nexa-s73-state\.json'/, 'small state file in the temp dir'); assert.match(ps, /nexa-s73-reboot-\$rb/, 'restart profile is separate from the run profiles');
  assert.ok(!/RunOnce|\\Run\b|Startup/i.test(ps.replace(/#.*$/gm, '')), 'no auto-resume persistence');
});
test('Windows-side sampling: read-only CIM every 5 s, summarized in the JSON', () => {
  assert.match(ps, /Get-CimInstance Win32_Process/); assert.match(ps, /TotalSeconds -lt 5/); assert.match(ps, /KernelModeTime\+\[double\]\$pr\.UserModeTime/); assert.match(ps, /WorkingSetSize/); assert.match(ps, /\$entry\.resources=SummarizeSamples/);
  assert.match(ps, /cpuAvgPct=\$null; cpuMaxPct=\$null; workingSetAvgMB=\$null; workingSetMaxMB=\$null; processCountMax=0/); assert.match(ps, /SampleNow\n/, 'sampling runs inside Pump');
  assert.match(ps, /\$_\.CommandLine\.Contains\(\$prof\)/, 'only this run\'s browser processes are sampled');
});
test('attestation: E11-E15 asked once in the console (y/n), passed to the page, no per-browser repetition', () => {
  for (const id of ['E11', 'E12', 'E13', 'E14', 'E15']) assert.ok(ps.includes("'" + id + "'"), id);
  assert.match(ps, /Read-Host \(\$q\[0\]\+' '\+\$q\[1\]\+' \(s\/n; Enter = nao sei\)'\)/); assert.match(ps, /\$script:attestJson=/); assert.match(ps, /'\/__attest'/);
  assert.ok(ps.indexOf('$questions=') < ps.indexOf('foreach($b in $Browsers)'), 'asked before the browser loop (once)');
});
test('final report: sanitized in-page, hash-only host, no names/paths in the environment block, leak abort', () => {
  assert.match(ps, /hostHash=\$hostHash/); assert.ok(!/computerName=|userName=|USERNAME\s*\)\s*\|/i.test(ps.split('$env_=')[1].split('\n')[0]), 'environment block has no computer/user name');
  assert.match(ps, /\$names=@\(\$env:COMPUTERNAME,\$env:USERNAME,\$env:USERDOMAIN,\$env:USERPROFILE,\$env:TEMP/); assert.match(ps, /'\?phase=summary'/); assert.match(ps, /@\(\$res\.leaks\)\.Count -gt 0[^\n]*exit 4/);
  assert.match(ps, /SINTETICO - sem paciente real/); assert.match(ps, /function Scrub-Text/); assert.match(ps, /\.md'\)\) \$res\.md; WriteUtf8 \(Join-Path \$OutDir \(\$baseName\+'\.html'\)\) \$res\.html/);
  assert.ok(!/\$OutDir[^\n]*\$all\.|\$all\.[^\n]*\$OutDir|\$all\.[a-zA-Z]+=\$prof|\$all\.[a-zA-Z]+=\$PSScriptRoot/.test(ps), 'paths are not stored into the report object');
});
test('page: no external origin, no network except loopback, writes only the synthetic vault', () => {
  const urls = [...html.matchAll(/https?:\/\/[^\s'"<>)]+/g)].map(m => m[0]);
  assert.ok(urls.every(u => u.startsWith('http://127.0.0.1')), 'external URL: ' + urls.join(','));
  assert.ok(!/localStorage\.setItem\([^)]*(token|password|key)/i.test(html)); assert.match(html, /synthetic:true/);
  for (const id of ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'C01', 'C02', 'C03', 'C04', 'E00', 'R01', 'M01', 'M02', 'M03', 'M04']) assert.ok(html.includes("'" + id + "'"), 'missing test ' + id);
  assert.match(html, /<script src="\/report-tools\.js"><\/script>/);
});
test('page phases are wired: 10 consultations, resource sampling, network loss, sleep, restart, summary', () => {
  assert.match(html, /const N=10,done=\[\]/); assert.match(html, /p50:r1\(pct\(P\.lat,\.5\)\),p95:r1\(pct\(P\.lat,\.95\)\),max:/); assert.match(html, /performance\.memory/); assert.match(html, /navigator\.storage\.estimate/);
  assert.match(html, /http:\/\/127\.0\.0\.1:9\/__queue/); assert.match(html, /navigator\.onLine-independent|Independente de navigator\.onLine/); assert.ok(!/navigator\.onLine/.test(html.replace(/[Ii]ndependente? (de|of) navigator\.onLine/g, '')), 'network-loss logic must not depend on navigator.onLine');
  assert.match(html, /Q\.get\('phase'\)==='sleep'/); assert.match(html, /Q\.get\('resume'\)==='restart'/); assert.match(html, /Q\.get\('phase'\)==='summary'/); assert.match(html, /gapAt&&stamps\.filter/);
});
test('honesty: untested manual evidence defaults to NOT_RUN, never PASS; simulated gap never PASS', () => {
  assert.match(html, /bloqueio NÃO observado/); assert.match(html, /nenhum evento offline observado — teste NÃO executado de fato/); assert.match(html, /Audibilidade só vale com a confirmação humana/);
  assert.match(html, /suspensao NAO observada/); assert.match(html, /else if\(SIM\)rec\(id,title,'NOT_RUN','EMULADO/); assert.match(html, /a==='y'\?'PASS':a==='n'\?'FAIL':'NOT_RUN'/);
});
test('eligibility checks embedded in the page match labs/nexa-s78/device-eligibility.html (E01-E15)', () => {
  const src = readFileSync(new URL('../labs/nexa-s78/device-eligibility.html', import.meta.url), 'utf8');
  const all = Array.from({ length: 15 }, (_, k) => 'E' + String(k + 1).padStart(2, '0'));
  assert.deepEqual([...src.matchAll(/add\('(E\d\d)'/g)].map(m => m[1]), all, 'source page lists E01-E15');
  for (const id of ['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09', 'E10']) assert.ok(html.includes("add('" + id + "'"), id);
  for (const id of ['E11', 'E12', 'E13', 'E14', 'E15']) assert.ok(html.includes("['" + id + "'"), id);
  assert.match(html, /MIN_FREE_MB=2048/); assert.match(src, /MIN_FREE_MB=2048/);
});
test('loopback server: allowlist, size caps, queue idempotency endpoints present', () => {
  assert.match(srv, /listen\(port,'127\.0\.0\.1'/); assert.ok(!/0\.0\.0\.0/.test(srv)); assert.match(srv, /body\(req,res,h,65536/); assert.match(srv, /body\(req,res,h,524288/); assert.match(srv, /const dup=q\.has\(k\)/);
  assert.ok(!/require\('(https|net|dgram|child_process)'\)/.test(srv), 'server has no outbound/exec modules');
});
test('README: one-page single-session procedure + troubleshooting + send-back only the JSON', () => {
  for (const s of ['SOMENTE DADOS SINTETICOS', 'PROCEDIMENTO', 'minutos', 'MICROFONE REAL', 'BLOQUEIO DE TELA', 'SUSPENDER/RETOMAR', 'REINICIO', '-Resume', 'Constrained Language Mode', 'antivirus', 'SmartScreen', 'ENVIE ESTE', 'unicamente S73-RESULT', 'NOT_RUN', 'nao suspende/reinicia/desliga']) assert.ok(readme.includes(s), 'README missing: ' + s);
  assert.ok(readme.split('\n').length <= 52, 'README stays one page-ish'); assert.ok(!/[^\x00-\x7F]/.test(readme), 'ASCII only');
});
