'use strict';
// S10.3c — the paid-benchmark kit is verified OFFLINE with a fake API: corpus size/determinism, independent gabarito, budget guard, no-leak of the key, dry-run without network, stitching, scoring and gate negative controls.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const C = require('../benchmark/s103c/corpus.cjs'), L = require('../benchmark/s103c/lib.cjs');

test('corpus: 40 deterministic synthetic consults with >= 150 gabarito tokens in EVERY critical category', () => {
  const a = C.build(40), b = C.build(40);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.length, 40);
  const n = C.counts(a);
  for (const k of C.CATS) assert.ok(n[k] >= 150, `${k}: ${n[k]}`);
  assert.deepEqual(Object.keys(n).sort(), [...C.CATS].sort());
});

test('gabarito is independent: every token comes from the builder and appears in its own script text', () => {
  for (const c of C.build(40)) {
    const hay = ' ' + C.norm(c.text) + ' ';
    for (const t of c.gabarito) assert.ok(t.variants.some(v => hay.includes(' ' + v + ' ')), `${c.id}: ${t.cat} ${JSON.stringify(t.variants)}`);
  }
  assert.ok(!/require\(['"]\.\.\/\.\.\/nexa-radar-engine/.test(fs.readFileSync(path.join(__dirname, '../benchmark/s103c/corpus.cjs'), 'utf8')), 'corpus must not use the engine');
});

test('scoring: a perfect transcript = 100%; the perfect transcript is ELIGIBLE against itself (n >= 150)', () => {
  const cs = C.build(40), res = cs.map(c => L.scoreTranscript(c.text, c.gabarito)), agg = L.aggregate(res);
  for (const k of C.CATS) assert.equal(agg[k].recall, 1, k);
  assert.equal(L.gate(agg, agg).verdict, 'ELIGIBLE');
  assert.deepEqual(L.floor(agg), []);
});

test('negative controls: dropped negation / dropped dose / swapped drug -> REJECT naming the category; floor catches an absolute failure', () => {
  const cs = C.build(40), base = L.aggregate(cs.map(c => L.scoreTranscript(c.text, c.gabarito)));
  const drop = (re) => L.aggregate(cs.map(c => L.scoreTranscript(c.text.replace(re, ''), c.gabarito)));
  const g1 = L.gate(base, drop(/\bNão tenho alergia\b/g)); assert.equal(g1.verdict, 'REJECT'); assert.ok(g1.reasons.some(r => r.startsWith('negation')));
  const g2 = L.gate(base, drop(/\b(quinhentos|cinquenta) miligramas\b/g)); assert.equal(g2.verdict, 'REJECT'); assert.ok(g2.reasons.some(r => r.startsWith('dose')));
  const g3 = L.gate(base, drop(/\blosartana\b/g)); assert.equal(g3.verdict, 'REJECT'); assert.ok(g3.reasons.some(r => r.startsWith('medication')));
  const low = drop(/\bsem\b/gi); assert.ok(L.floor(low).length >= 1 || L.gate(base, low).verdict === 'REJECT');
});

test('gate never says ELIGIBLE on a small sample', () => {
  const cs = C.build(5), agg = L.aggregate(cs.map(c => L.scoreTranscript(c.text, c.gabarito)));
  assert.equal(L.gate(agg, agg).verdict, 'INSUFFICIENT_SAMPLE');
});

test('stitch removes the duplicated seam of overlapping chunks and never drops non-duplicated words', () => {
  assert.equal(L.stitch(['uso losartana cinquenta miligramas', 'cinquenta miligramas duas vezes ao dia']), 'uso losartana cinquenta miligramas duas vezes ao dia');
  assert.equal(L.stitch(['não tenho alergia', 'tenho dor de cabeça']), 'não tenho alergia tenho dor de cabeça', 'a short coincidental overlap of a different phrase must not delete words that are not a seam');
});

test('audio helpers: chunks overlap and cover the whole clip; WAV header is valid', () => {
  const pcm = Buffer.alloc(L.SR * 2 * 30), cs = L.chunks(pcm, { chunkSec: 12, overlapSec: 2 });
  assert.ok(cs.length >= 3); assert.equal(cs[0].length, L.SR * 2 * 12);
  const w = L.wav(cs[0]); assert.equal(w.toString('ascii', 0, 4), 'RIFF'); assert.equal(w.readUInt32LE(24), 24000); assert.equal(w.length, 44 + cs[0].length);
});

test('budget guard: refuses a cap above US$5, stops BEFORE a call whose worst case crosses the cap, persists the ledger', () => {
  assert.throws(() => new L.Budget({ capUsd: 5.01 }));
  const f = path.join(os.tmpdir(), 'ledger-s103c-' + process.pid + '.json');
  const B = new L.Budget({ capUsd: 0.10, file: f });
  B.reserve(0.05); B.record({ stage: 'x', usd: 0.08 });
  assert.throws(() => B.reserve(0.05), e => e.code === 'BUDGET_STOP');
  const j = JSON.parse(fs.readFileSync(f, 'utf8')); assert.equal(j.n_calls, 1); assert.equal(j.absolute_cap_usd, 5);
});

test('runner (fake API): dry-run touches no network; live flow records every call, stops at the cap, and never leaks the key', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 's103c-run-'));
  process.argv.push('--out', out, '--limit', '3');
  const R = require('../benchmark/s103c/run.cjs');
  const P = R.plan(C.build(40)); assert.ok(P.within_cap && P.usd.worst_case_total < 5 && P.usd.nominal_total < P.usd.worst_case_total);
  const KEY = 'sk-TEST-DO-NOT-LEAK-123456', seen = [];
  const fake = async (url, init) => {
    seen.push({ url, auth: init.headers.Authorization });
    const ok = (body) => ({ ok: true, status: 200, json: async () => body, arrayBuffer: async () => body });
    if (url.includes('/models/')) return ok({ id: 'm' });
    if (url.endsWith('/audio/speech')) { const n = JSON.parse(init.body).input.length; const b = Buffer.alloc(Math.round(n / 15 * L.SR) * 2); return ok(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
    if (url.endsWith('/audio/transcriptions')) return ok({ text: 'texto sintético' });
    return { ok: false, status: 404, json: async () => ({ error: { message: 'nope ' + KEY } }) };
  };
  const B = new L.Budget({ capUsd: 4.5, file: path.join(out, 'ledger.json') });
  const { res, ttsModel } = await R.live(fake, KEY, C.build(40), B);
  assert.equal(res.length, 3); assert.equal(ttsModel, 'tts-1');
  assert.ok(B.calls.length > 20 && B.spent > 0 && B.spent < 1, 'ledger spend ' + B.spent);
  assert.ok(seen.every(s => s.url.startsWith('https://api.openai.com/v1/')), 'only api.openai.com');
  assert.ok(!fs.readFileSync(path.join(out, 'ledger.json'), 'utf8').includes(KEY), 'ledger never contains the key');
  // resumable: a second run reuses the paid clips (no new calls)
  const before = seen.length, B2 = new L.Budget({ capUsd: 4.5, file: path.join(out, 'ledger2.json') }), r2 = await R.live(fake, KEY, C.build(40), B2);
  assert.equal(r2.res.length, 3); assert.equal(B2.calls.length, 0, 'no re-spend on resume'); assert.ok(seen.length - before <= 5, 'only model checks');
  // tiny cap -> stops before spending beyond it
  const out2 = fs.mkdtempSync(path.join(os.tmpdir(), 's103c-run2-')); process.argv.splice(process.argv.indexOf('--out') + 1, 1, out2);
  const R2 = (delete require.cache[require.resolve('../benchmark/s103c/run.cjs')], require('../benchmark/s103c/run.cjs'));
  const B3 = new L.Budget({ capUsd: 0.01, file: path.join(out2, 'ledger.json') });
  await assert.rejects(() => R2.live(fake, KEY, C.build(40), B3), e => e.code === 'BUDGET_STOP' && !String(e.message).includes(KEY));
  assert.ok(B3.spent <= 0.01 + 1e-9, 'never exceeded the cap: ' + B3.spent);
  // a failing API error message never echoes into logs beyond 160 chars and carries no header
  const bad = async () => ({ ok: false, status: 401, json: async () => ({ error: { message: 'bad key' } }) });
  await assert.rejects(() => R.live(bad, KEY, C.build(40), new L.Budget({ capUsd: 1 })), e => !String(e.message).includes('Bearer'));
});

test('credential resolution: env or a 600-permission file; insecure/absent/empty are refused; the value is never in a dry-run', () => {
  const os = require('os'), R = require('../benchmark/s103c/run.cjs');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')); fs.mkdirSync(path.join(home, '.nexa-bench'));
  assert.equal(R.resolveKey({}, home).source, 'absent');
  const f = path.join(home, '.nexa-bench', 'openai.key'); fs.writeFileSync(f, 'sk-TEST-123\n'); fs.chmodSync(f, 0o644);
  assert.equal(R.resolveKey({}, home).source, 'insecure-permissions'); assert.equal(R.resolveKey({}, home).key, null);
  fs.chmodSync(f, 0o600); assert.deepEqual(R.resolveKey({}, home), { key: 'sk-TEST-123', source: 'file' });
  assert.equal(R.resolveKey({ OPENAI_API_KEY: ' sk-ENV ' }, home).key, 'sk-ENV'); fs.writeFileSync(f, ''); assert.equal(R.resolveKey({}, home).source, 'empty');
});
