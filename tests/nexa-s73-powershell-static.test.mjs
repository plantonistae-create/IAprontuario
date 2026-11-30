// STATIC checks of the Windows executor. This is NOT a PowerShell parse and NOT a Windows run:
// no PowerShell is available on the build machine. It catches lexical breakage (unbalanced quotes/braces),
// PowerShell-7-only syntax (the target is Windows PowerShell 5.1) and any institutional-policy tampering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ps = readFileSync(new URL('../labs/nexa-s73/Run-NEXA-S73.ps1', import.meta.url), 'utf8');
const cmd = readFileSync(new URL('../labs/nexa-s73/RUN-NEXA-S73.cmd', import.meta.url), 'utf8');

// minimal PS lexer: strips comments, here-strings and string literals; returns code skeleton + errors
function skeleton(src) {
  let out = '', i = 0; const err = [];
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '<' && n === '#') { const e = src.indexOf('#>', i + 2); if (e < 0) { err.push('unterminated block comment'); break; } i = e + 2; continue; }
    if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '@' && (n === "'" || n === '"') && /\r?\n/.test(src.slice(i + 2, i + 4))) {
      const close = '\n' + n + '@'; const e = src.indexOf(close, i + 2); if (e < 0) { err.push('unterminated here-string'); break; } i = e + 3; out += ' "" '; continue;
    }
    if (c === "'") { let j = i + 1; for (; j < src.length; j++) { if (src[j] === "'") { if (src[j + 1] === "'") { j++; continue; } break; } if (src[j] === '\n') { err.push('newline in single-quoted string at ' + i); break; } } i = j + 1; out += ' "" '; continue; }
    if (c === '"') {
      let j = i + 1, depth = 0; let sub = '';
      for (; j < src.length; j++) {
        const d = src[j];
        if (d === '`') { j++; continue; }
        if (d === '"' && src[j + 1] === '"') { j++; continue; }
        if (depth === 0 && d === '"') break;
        if (d === '$' && src[j + 1] === '(') { depth++; sub += '('; j++; continue; }
        if (depth > 0) { if (d === '(') depth++; if (d === ')') { depth--; } sub += d; }
      }
      if (j >= src.length) err.push('unterminated double-quoted string at ' + i);
      i = j + 1; out += ' "" ' + skeleton(sub.replace(/^\(|\)$/g, '')).out.replace(/[\s\S]*/, (m) => m.replace(/[()]/g, '')) ; continue;
    }
    out += c; i++;
  }
  return { out, err };
}
const { out: code, err } = skeleton(ps);
const count = (re) => (code.match(re) || []).length;

test('lexical: strings, comments and here-strings terminate', () => assert.deepEqual(err, []));
test('lexical: braces, parentheses and brackets balance', () => {
  for (const [o, c, nm] of [['{', '}', 'braces'], ['(', ')', 'parens'], ['[', ']', 'brackets']]) {
    assert.equal(count(new RegExp('\\' + o, 'g')), count(new RegExp('\\' + c, 'g')), nm + ' unbalanced');
  }
});
test('target is Windows PowerShell 5.1: no PowerShell-7-only syntax', () => {
  assert.match(ps, /^#requires -Version 5\.1/m);
  for (const [re, why] of [[/\?\?/, 'null-coalescing ??'], [/\?\./, 'null-conditional ?.'], [/\)\s*&&\s|\)\s*\|\|\s/, 'pipeline chain &&/||'], [/-Parallel\b/, '-Parallel'], [/-AsHashtable/, '-AsHashtable'], [/Join-String|Test-Json|Get-Error\b/, 'PS7-only cmdlet'], [/\bforeach\s*\(.*\s-Parallel/, 'parallel foreach']]) {
    assert.ok(!re.test(code), 'PS7-only: ' + why);
  }
});
test('no tampering with registry, antivirus, policies, elevation or network exposure', () => {
  for (const [re, why] of [[/Set-ItemProperty|New-ItemProperty|Remove-ItemProperty|reg\s+(add|delete|import)/i, 'registry write'], [/Add-MpPreference|Set-MpPreference|Disable-|Set-ExecutionPolicy|Set-NetFirewall|netsh|New-NetFirewall/i, 'AV/firewall/policy'], [/-Verb\s+RunAs|runas\b/i, 'elevation'], [/0\.0\.0\.0|\+:\d|http:\/\/\*|\[::\]/, 'non-loopback listener'], [/Invoke-WebRequest|Invoke-RestMethod|Net\.WebClient|curl\b|wget\b|Start-BitsTransfer/i, 'outbound network'], [/Register-ScheduledTask|schtasks|New-Service|sc\.exe/i, 'persistence']]) {
    assert.ok(!re.test(code), 'forbidden: ' + why);
  }
  assert.match(ps, /\$listener\.Prefixes\.Add\("http:\/\/127\.0\.0\.1:\$Port\/"\)/);
});
test('reads policies only (HKLM/HKCU Policies via Get-ItemProperty/Test-Path)', () => {
  assert.match(ps, /Get-ItemProperty \$k/);
});
test('Stop-Process only inside KillProfile (profile-scoped)', () => {
  const lines = ps.split('\n').filter((l) => /Stop-Process/.test(l));
  assert.equal(lines.length, 1); assert.match(lines[0], /function KillProfile/);
  assert.match(ps, /\$_\.CommandLine\.Contains\(\$prof\)/);
});
test('integrity and preflight present', () => {
  assert.match(ps, /Get-FileHash -Algorithm SHA256/);
  assert.match(ps, /LanguageMode -ne 'FullLanguage'/);
  assert.match(ps, /\$env:OS -ne 'Windows_NT'/);
  assert.match(ps, /catch\{ \$OutDir=Join-Path \$env:TEMP/);
});
test('temporary profile handling: quoted --user-data-dir, removed unless -KeepProfiles', () => {
  assert.match(ps, /--user-data-dir="'\+\$prof\+'"/);
  assert.match(ps, /if\(-not \$KeepProfiles/);
});
test('launcher: no admin, no policy change, CRLF, explains failure', () => {
  assert.match(cmd, /-NoProfile -ExecutionPolicy Bypass -File "%~dp0Run-NEXA-S73\.ps1"/);
  assert.ok(!/runas|reg add|Set-ExecutionPolicy/i.test(cmd));
  assert.ok(cmd.includes('\r\n') && !/[^\r]\n/.test(cmd), 'CRLF line endings');
  assert.match(cmd, /if errorlevel 1/);
});
test('negative control: the lexer detects an unterminated string and unbalanced brace', () => {
  assert.notDeepEqual(skeleton('Write-Host "abc').err, []);
  const s = skeleton('if($x){ Write-Host 1 ').out;
  assert.notEqual((s.match(/\{/g) || []).length, (s.match(/\}/g) || []).length);
});
