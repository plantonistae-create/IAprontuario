// S7.9 — final report: sanitization (no computer name / user / path / IP leaks, fed with a FAKE Windows environment) and one-page summary.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../labs/nexa-s73/report-tools.js');
const FAKE = { computer: 'LAB-PC-0042', user: 'jsilva', domain: 'HOSPDOM', profile: 'C:\\Users\\jsilva', temp: 'C:\\Users\\jsilva\\AppData\\Local\\Temp', pkg: 'D:\\Pacotes\\Dra Maria\\NEXA-S79-WINDOWS-PACKAGE', unc: '\\\\FILESRV01\\perfis$\\jsilva', ip: '192.168.15.77', ipv6: 'fe80:0:0:0:1c2b:3d4e:5f60:7182', mail: 'maria.silva@hospital.local', url: 'https://intranet.hospital.local/portal?u=jsilva' };
const names = [FAKE.computer, FAKE.user, FAKE.domain, FAKE.profile, FAKE.temp, FAKE.pkg];
const tests_ = { A01: { title: 'ok', status: 'PASS', detail: 'mime=audio/webm;codecs=opus' }, C01: { title: 'dez consultas', status: 'PASS', detail: 'ms por consulta: 10/6/6' }, C04: { title: 'sleep', status: 'NOT_RUN', detail: 'suspensao NAO observada em ' + FAKE.temp } };
const report = () => ({ suite: 'nexa-s79-windows-package', synthetic: true, packageHash: 'a'.repeat(64),
  environment: { windows: 'Microsoft Windows 10 Pro', build: '19045', hostHash: 'abcdef012345', ramGB: 4, computerName: FAKE.computer, userName: FAKE.user, note: 'host ' + FAKE.computer + ' user ' + FAKE.user + ' ' + FAKE.profile },
  browsers: { edge: { installed: true, version: '120.0.2210.91', policies: { HKLMDownloadDirectory: FAKE.pkg, HKCUHomepage: FAKE.url, HKLMProxy: FAKE.ip + ':3128', mail: FAKE.mail, share: FAKE.unc, v6: FAKE.ipv6 },
    reports: { auto: { tests: tests_, eligibility: { verdict: 'AUTOMATICO_OK_PENDENTE_ATESTACAO', results: [{ id: 'E01', req: 'contexto seguro', status: 'PASS', detail: 'http://127.0.0.1:18473' }, { id: 'E14', req: 'bloqueio', status: 'FAIL', detail: 'atestado por pessoa (NAO)' }] } } },
    lockEvaluation: { verdict: 'CONTINUOU sem lacuna relevante' }, resources: { samples: 6, cpuAvgPct: 3.1, cpuMaxPct: 9.4, workingSetMaxMB: 410, processCountMax: 7 }, sleep: 'NOT_RUN (-SkipSleep)' },
    chrome: { installed: false, status: 'NOT_RUN', reason: 'navegador nao instalado' } }, restart: { status: 'NOT_RUN', detail: 'preparado em ' + FAKE.temp } });
const LEAKY = [FAKE.computer, FAKE.user, FAKE.domain, 'LAB-PC', 'Users\\', 'AppData', FAKE.ip, 'fe80:', 'FILESRV01', 'hospital.local', 'Dra Maria', 'D:\\', 'C:\\'];
test('fixture really is leaky before sanitizing (negative control)', () => {
  const raw = JSON.stringify(report()); for (const s of [FAKE.computer, FAKE.user, FAKE.ip, FAKE.mail, 'FILESRV01', 'AppData', FAKE.profile.replace(/\\/g, '\\\\')]) assert.ok(raw.includes(s), s);
  assert.ok(T.findLeaks(raw, names).length >= 5, 'detector sees the leaks');
});
test('finalize(): json + md + html contain no computer name, user, domain, path, UNC, e-mail, internal URL or non-loopback IP', () => {
  const f = T.finalize(report(), { names }); const all = f.json + f.md + f.html;
  assert.deepEqual(f.leaks, []);
  for (const s of LEAKY) assert.ok(!all.toLowerCase().includes(s.toLowerCase()), 'leaked: ' + s);
  assert.ok(!/[A-Za-z]:\\/.test(all) && !/\\\\[A-Za-z]/.test(all.replace(/\\n|\\t|\\"/g, '')) , 'no path-like strings');
  assert.ok(!/(?<![\d.])(?!127\.0\.0\.1)\d{1,3}(\.\d{1,3}){3}(?![\d.])/.test(all), 'no foreign IPv4');
  const j = JSON.parse(f.json); assert.equal(j.environment.computerName, undefined); assert.equal(j.environment.userName, undefined); assert.equal(j.environment.hostHash, 'abcdef012345');
});
test('keeps legitimate content: loopback origin, browser version, statuses, statement, hash', () => {
  const f = T.finalize(report(), { names }); assert.ok(f.json.includes('http://127.0.0.1:18473')); assert.ok(f.json.includes('120.0.2210.91')); assert.ok(f.json.includes('10.0.19045') || f.json.includes('19045'));
  const j = JSON.parse(f.json); assert.equal(j.statement, 'SINTETICO - sem paciente real'); assert.equal(j.synthetic, true); assert.ok(f.md.includes('SINTETICO - sem paciente real') && f.html.includes('SINTETICO - sem paciente real'));
});
test('summary: PASS/FAIL/NOT_RUN per item, overall verdict, counts consistent, not-run browsers and restart listed', () => {
  const s = T.summarize(report()); const by = id => s.items.filter(i => i.id === id);
  assert.equal(by('A01')[0].status, 'PASS'); assert.equal(by('C04')[0].status, 'NOT_RUN'); assert.equal(by('E14')[0].status, 'FAIL'); assert.equal(by('L01')[0].status, 'PASS'); assert.equal(by('W01')[0].status, 'PASS');
  assert.equal(by('BROWSER')[0].status, 'NOT_RUN'); assert.equal(by('BROWSER')[0].browser, 'chrome'); assert.equal(by('R01')[0].status, 'NOT_RUN');
  assert.equal(s.overall, 'FAIL'); assert.equal(Object.values(s.counts).reduce((a, b) => a + b, 0), s.items.length);
  const ok = report(); delete ok.browsers.edge.reports.auto.eligibility; ok.browsers.edge.reports.auto.tests.C04.status = 'PASS'; assert.equal(T.summarize(ok).overall, 'INCOMPLETO', 'any NOT_RUN keeps it INCOMPLETO, never PASS');
  for (const st of ['PASS', 'FAIL', 'NOT_RUN']) assert.ok(s.md.includes('| ' + st + ' |'), 'md has ' + st);
});
test('unknown or missing statuses are NOT_RUN, never PASS (honesty)', () => {
  const r = report(); r.browsers.edge.reports.auto.tests.A01.status = 'MAYBE'; assert.equal(T.summarize(r).items.find(i => i.id === 'A01').status, 'NOT_RUN');
  const empty = T.summarize({ browsers: { edge: { installed: true, reports: {} } } }); assert.ok(empty.items.every(i => i.status !== 'PASS')); assert.equal(empty.overall, 'INCOMPLETO');
});
test('names shorter than 3 chars are ignored (no destruction of the text) and the sanitizer is idempotent', () => {
  assert.equal(T.scrubString('abc xy z', ['xy', 'z']), 'abc xy z'); const once = T.sanitize(report(), { names }); assert.deepEqual(T.sanitize(once, { names }), once);
});
test('leak detector catches a deliberately leaky output', () => {
  assert.ok(T.findLeaks('abrir C:\\Users\\jsilva\\x', []).length > 0); assert.ok(T.findLeaks('ip 10.1.2.3', []).length > 0); assert.ok(T.findLeaks('host LAB-PC-0042', ['LAB-PC-0042']).length > 0); assert.deepEqual(T.findLeaks('http://127.0.0.1:18473/ ok 120.0.2210.91', []), []);
});
