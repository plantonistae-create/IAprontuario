#!/usr/bin/env node
'use strict';
// S10.3c T0 vs T5 benchmark runner (SYNTHETIC audio only). DEFAULT = DRY RUN: no network, no key read, prints the plan and the worst-case budget.
// A live run requires ALL of: --execute, env NEXA_BENCH_CAP_USD (<= 5), env OPENAI_API_KEY (a DEDICATED key; also set a US$5 project limit in the OpenAI dashboard as a second guard).
// It talks ONLY to api.openai.com. It never touches Supabase, production, flags, or any NEXA record.
// Every call goes through the budget ledger (reserve the worst case BEFORE, record AFTER) and stops at the cap.
const fs = require('fs'), path = require('path');
const C = require('./corpus.cjs'), L = require('./lib.cjs');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const EXECUTE = process.argv.includes('--execute');
const OUT = path.resolve(arg('out', 'benchmark/s103c/out'));
const LIMIT = Number(arg('limit', 40));
const VOICES = { 'Médico': 'onyx', 'Paciente': 'nova' };
const API = 'https://api.openai.com/v1';

// Chave dedicada: variável de ambiente OPENAI_API_KEY ou arquivo ~/.nexa-bench/openai.key (permissão 600, fora do repositório, criado por Configurar-chave-benchmark.command).
// A chave nunca é impressa, registrada nem enviada a outro destino que não api.openai.com.
function resolveKey(env = process.env, home = require('os').homedir()) {
  if (env.OPENAI_API_KEY) return { key: env.OPENAI_API_KEY.trim(), source: 'env' };
  const f = path.join(home, '.nexa-bench', 'openai.key');
  if (!fs.existsSync(f)) return { key: null, source: 'absent' };
  const mode = fs.statSync(f).mode & 0o777;
  if (mode & 0o077) return { key: null, source: 'insecure-permissions', mode: mode.toString(8) };   // recusa arquivo legível por outros usuários
  const k = fs.readFileSync(f, 'utf8').trim();
  return k ? { key: k, source: 'file' } : { key: null, source: 'empty' };
}

function plan(cs) {
  const chars = cs.reduce((a, c) => a + c.turns.reduce((s, t) => s + t.text.length, 0), 0);
  const words = cs.reduce((a, c) => a + c.text.split(/\s+/).length, 0);
  const min = words / 150;                                   // ~150 words/min TTS pace (estimate)
  const tts1 = chars * L.PRICE.ttsPerMChars['tts-1'] / 1e6, ttsMini = min * L.PRICE.ttsMiniPerMin;
  const t0 = min * L.PRICE.transcribe, t5 = min * (12 / 10) * L.PRICE.transcribe, live = min * L.PRICE.mini;
  const nominal = Math.max(tts1, ttsMini) + t0 + t5 + live;
  const worst = Math.max(tts1, ttsMini) * L.WORST.tts + (t0 + t5 + live) * L.WORST.transcribe;
  const r = x => +x.toFixed(3);
  return {
    consults: cs.length, chars, words, audio_minutes_est: +min.toFixed(1),
    usd: { tts_tts1: r(tts1), tts_4o_mini_tts_est: r(ttsMini), T0_final_4o_transcribe: r(t0), T5_chunked_4o_transcribe_20pct_overlap: r(t5), T2_live_mini_transcribe: r(live), nominal_total: r(nominal), worst_case_total: r(worst) },
    cap_operating: L.DEFAULT_CAP_USD, cap_absolute: L.ABSOLUTE_CAP_USD, within_cap: worst <= L.DEFAULT_CAP_USD,
  };
}

async function api(fetchImpl, key, pathName, init, retries = 1) {
  for (let a = 0; ; a++) {
    const r = await fetchImpl(API + pathName, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + key } });
    if (r.ok) return r;
    if (a < retries && (r.status === 429 || r.status >= 500)) { await new Promise(x => setTimeout(x, 1500 * (a + 1))); continue; }
    let m = ''; try { m = (await r.json()).error?.message || ''; } catch { /* no body */ }
    throw new Error(`OpenAI ${r.status} ${String(m).slice(0, 160)}`);     // never include headers (the key)
  }
}
async function modelOk(f, k, id) { try { await api(f, k, '/models/' + id, { method: 'GET' }, 0); return true; } catch { return false; } }

async function tts(f, k, B, model, voice, text) {
  B.reserve(L.costTts(model, text.length, text.length / 15) * L.WORST.tts);              // ~15 chars/s
  const r = await api(f, k, '/audio/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, voice, input: text, response_format: 'pcm' }) });
  const pcm = Buffer.from(await r.arrayBuffer());
  B.record({ stage: 'tts', model, chars: text.length, sec: +L.seconds(pcm).toFixed(2), usd: +L.costTts(model, text.length, L.seconds(pcm)).toFixed(6) });
  return pcm;
}
async function transcribe(f, k, B, model, pcm, stage) {
  const sec = L.seconds(pcm);
  B.reserve(L.costTranscribe(sec, model) * L.WORST.transcribe);
  const fd = new FormData();
  fd.append('file', new Blob([L.wav(pcm)], { type: 'audio/wav' }), 'a.wav'); fd.append('model', model); fd.append('language', 'pt'); fd.append('response_format', 'json');
  const j = await (await api(f, k, '/audio/transcriptions', { method: 'POST', body: fd })).json();
  B.record({ stage, model, sec: +sec.toFixed(2), usd: +L.costTranscribe(sec, model).toFixed(6) });
  return String(j.text || '');
}

async function live(f, key, cs, B) {
  fs.mkdirSync(OUT, { recursive: true });
  const ttsModel = (await modelOk(f, key, 'tts-1')) ? 'tts-1' : (await modelOk(f, key, 'gpt-4o-mini-tts')) ? 'gpt-4o-mini-tts' : null;
  if (!ttsModel) throw new Error('no TTS model available for this key');
  for (const m of ['gpt-4o-transcribe', 'gpt-4o-mini-transcribe']) if (!(await modelOk(f, key, m))) throw new Error('model unavailable: ' + m);
  const res = [];
  for (const [idx, c] of cs.slice(0, LIMIT).entries()) {
    const cf = path.join(OUT, c.id + '.json');
    if (fs.existsSync(cf)) { res.push(JSON.parse(fs.readFileSync(cf, 'utf8'))); continue; }       // resumable: already-paid clips are reused
    const before = B.spent, parts = [];
    for (const t of c.turns) parts.push(await tts(f, key, B, ttsModel, VOICES[t.speaker], t.text), L.silence(350));
    const pcm = Buffer.concat(parts);
    fs.writeFileSync(path.join(OUT, c.id + '.wav'), L.wav(pcm));
    const T0 = await transcribe(f, key, B, 'gpt-4o-transcribe', pcm, 'T0_final');
    const T5 = L.stitch(await Promise.all(L.chunks(pcm, { chunkSec: 12, overlapSec: 2 }).map(p => transcribe(f, key, B, 'gpt-4o-transcribe', p, 'T5_chunk'))));
    const T2 = (await Promise.all(L.chunks(pcm, { chunkSec: 8, overlapSec: 0 }).map(p => transcribe(f, key, B, 'gpt-4o-mini-transcribe', p, 'T2_live_chunk')))).join(' ');
    const rec = { id: c.id, sec: +L.seconds(pcm).toFixed(1), T0, T5, T2, usd: +(B.spent - before).toFixed(5) };
    fs.writeFileSync(cf, JSON.stringify(rec)); res.push(rec);
    const projected = (B.spent / res.length) * cs.length * 1.15;                                  // after the 2 pilot clips, stop if the projection crosses the cap
    if (res.length === 2 && projected > B.cap) throw Object.assign(new Error(`PROJECTION_STOP: projected ${projected.toFixed(2)} > cap ${B.cap}`), { code: 'BUDGET_STOP' });
    console.log(`[${idx + 1}/${Math.min(LIMIT, cs.length)}] ${c.id} ${rec.sec}s spent~US$${B.spent.toFixed(3)}/${B.cap}`);
  }
  return { res, ttsModel };
}

function report(cs, res) {
  const byId = Object.fromEntries(cs.map(c => [c.id, c]));
  const S = k => L.aggregate(res.map(r => L.scoreTranscript(r[k], byId[r.id].gabarito)));
  const A = { T0: S('T0'), T5: S('T5'), T2: S('T2') };
  const abs = Object.fromEntries(Object.entries(A).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([c, x]) => [c, { n: x.n, recall_pct: +(x.recall * 100).toFixed(2) }]))]));
  return { absolute_recall: abs, T5_vs_T0: L.gate(A.T0, A.T5), T5_absolute_floor_violations: L.floor(A.T5), T2_vs_T0: L.gate(A.T0, A.T2), T2_absolute_floor_violations: L.floor(A.T2), n_consults: res.length };
}

module.exports = { plan, report, live, resolveKey };

if (require.main === module) (async () => {
  const cs = C.build(40), P = plan(cs);
  if (!EXECUTE) { const k = resolveKey(); console.log('DRY RUN (no network, no spend)\ncredencial: ' + (k.key ? 'ENCONTRADA (' + k.source + ') — valor não é exibido' : 'ausente (' + k.source + ')') + '\n' + JSON.stringify(P, null, 1)); process.exit(0); }
  const cap = Number(process.env.NEXA_BENCH_CAP_USD);
  if (!(cap > 0 && cap <= L.ABSOLUTE_CAP_USD)) { console.error('Refusing: set NEXA_BENCH_CAP_USD (0 < cap <= 5) explicitly.'); process.exit(2); }
  const K = resolveKey(); if (!K.key) { console.error('Refusing: no credential (' + K.source + '). Run Configurar-chave-benchmark.command (dedicated key; never paste it in chat).'); process.exit(2); }
  if (!P.within_cap && LIMIT >= 40) { console.error('Refusing: worst-case plan exceeds the operating cap.'); process.exit(2); }
  fs.mkdirSync(OUT, { recursive: true });
  const B = new L.Budget({ capUsd: Math.min(cap, L.DEFAULT_CAP_USD), file: path.join(OUT, 'ledger.json') });
  try {
    const { res, ttsModel } = await live(fetch, K.key, cs, B);
    const rep = { ...report(cs, res), tts_model: ttsModel, spent_estimated_usd: +B.spent.toFixed(4), cap_usd: B.cap, note: 'SYNTHETIC audio only. Spend is estimated from official per-unit prices x measured durations (the API returns no usage); reconcile with the OpenAI usage page.' };
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(rep, null, 1));
    console.log(JSON.stringify(rep, null, 1));
  } catch (e) {
    B.save();
    console.error((e.code === 'BUDGET_STOP' ? 'STOPPED BY BUDGET GUARD: ' : 'ERROR: ') + e.message);
    console.error('spent~US$' + B.spent.toFixed(4));
    process.exit(e.code === 'BUDGET_STOP' ? 3 : 1);
  }
})();
