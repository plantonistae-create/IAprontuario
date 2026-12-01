#!/usr/bin/env node
// NEXA S93 - strictly synthetic hosted validation harness. Zero dependencies (Node >= 20 fetch).
// Default is DRY-RUN: prints the plan and performs NO network and reads NO credentials.
// Real execution needs BOTH --i-have-authorization and --execute (plus the env/creds described in
// docs/NEXA_S93_HOSTED_VALIDATION.md). Never prints tokens, passwords, emails or clinical text.
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const LIMITS = Object.freeze({
  maxRows: 20, plannedRows: 3, maxAudioSeconds: 12, maxPaidCalls: 1, costCapUsd: 0.25,
  maxRowBytes: 64 * 1024, httpTimeoutMs: 30000, paidTimeoutMs: 120000,
});
const PREFIX = 's93-test-';
const DEFAULT_ORIGIN = 'https://plantonistae-create.github.io';
const FN_PATH = '/functions/v1/process-consultation';
const HEADERS_ALLOWLIST = ['access-control-allow-origin', 'access-control-allow-headers', 'access-control-allow-methods', 'vary', 'cache-control', 'content-type'];
const SPOKEN_TEXT = 'Consulta fictícia. Paciente fictício, trinta anos, dor de cabeça leve há dois dias, sem febre. Conduta: hidratação.';

// COST: prices are intentionally NOT hardcoded (no price table exists in the repo; docs/NEXA_S80_COST_DIAGNOSTICS.md
// states "Nenhum valor em dolares e afirmado"). Without proven prices AND proven output caps the bound is UNPROVEN.
export function costBound() {
  return {
    cap_usd: LIMITS.costCapUsd, status: 'UNPROVEN',
    stages: [
      { stage: 'transcription', model_default: 'gpt-4o-transcribe', endpoint: 'api.openai.com/v1/audio/transcriptions', input_cap: `audio <= ${LIMITS.maxAudioSeconds}s (harness-enforced)` },
      { stage: 'documentation', model_default: 'gpt-5.6-terra', endpoint: 'api.openai.com/v1/responses', output_cap: 'NONE in code (no max_output_tokens); strict json_schema + reasoning.effort=low only' },
      { stage: 'clinical_assistance', model_default: 'gpt-5.6-terra', endpoint: 'api.openai.com/v1/responses', output_cap: 'NONE in code (no max_output_tokens)' },
    ],
    reasons: [
      'No price table for these models exists in repo docs (no invented prices).',
      'Structuring calls have no max_output_tokens cap; output tokens are bounded only by the JSON schema.',
      'Server may inject up to 5 default admin style examples into the prompt (size unknown to the harness).',
      'Models are overridable by server env (OPENAI_*_MODEL) and AI_PROVIDER may be gemini; deployed config is unknown.',
    ],
    mitigations: ['exactly one paid call, no automatic retry', `audio hard-trimmed to <= ${LIMITS.maxAudioSeconds}s`, `${LIMITS.paidTimeoutMs} ms timeout`],
  };
}

export function parseArgs(argv) {
  const f = { execute: false, auth: false, acceptUnproven: false, help: false, unknown: [] };
  for (const a of argv) {
    if (a === '--execute') f.execute = true;
    else if (a === '--i-have-authorization') f.auth = true;
    else if (a === '--accept-unproven-cost') f.acceptUnproven = true;
    else if (a === '--help') f.help = true;
    else f.unknown.push(a);
  }
  return f;
}

export function planText() {
  const c = costBound();
  return [
    'NEXA S93 hosted validation - PLAN (dry-run: no network, no credentials read)',
    '0 plan + cost guard',
    '1 preflight OPTIONS (Pages origin + x-nexa-capture-transcript), headers allowlist only',
    '2 sign in A and B (password grant), tokens never printed',
    `3 A inserts ${LIMITS.plannedRows} consultation_history rows, id "${PREFIX}<run>-<n>" (hard max ${LIMITS.maxRows}), client-shaped payload`,
    '4 readback ACK (updated_at/sync_version), idempotent re-upsert, send-drop-resend CAS',
    '5 B tries read/update/delete of A rows through RLS (expects 0 rows / no effect)',
    '6 row size / count sanity (no pg_database_size)',
    `7 ONE process-consultation call as A, synthetic pt-BR audio <= ${LIMITS.maxAudioSeconds}s, no retry`,
    '8 cleanup: delete ONLY rows created in this run, verify none remain',
    '9 sanitized JSON report',
    `COST: cap US$${c.cap_usd}; bound ${c.status}. ${c.reasons.join(' ')}`,
    '--execute requires --i-have-authorization, NEXA_S93_CREDS_FILE (0600), NEXA_S93_EXPECT_REF, and --accept-unproven-cost while the bound is UNPROVEN.',
  ].join('\n');
}

const sha = (b) => createHash('sha256').update(b).digest('hex');
export class Refusal extends Error {}

export function loadCreds(env) {
  const path = env.NEXA_S93_CREDS_FILE;
  if (!path) throw new Refusal('NEXA_S93_CREDS_FILE not set');
  let st;
  try { st = lstatSync(path); } catch { throw new Refusal('creds file not readable'); }
  if (!st.isFile()) throw new Refusal('creds path is not a regular file');
  if ((st.mode & 0o077) !== 0) throw new Refusal('creds file must be mode 0600 (no group/world access)');
  if (typeof process.getuid === 'function' && st.uid !== process.getuid()) throw new Refusal('creds file not owned by current user');
  let c;
  try { c = JSON.parse(readFileSync(path, 'utf8')); } catch { throw new Refusal('creds file is not valid JSON'); }
  const ok = c && typeof c.supabaseUrl === 'string' && typeof c.anonKey === 'string'
    && ['A', 'B'].every((k) => c[k] && typeof c[k].email === 'string' && typeof c[k].password === 'string');
  if (!ok) throw new Refusal('creds file missing required fields');
  const stub = env.NEXA_S93_ALLOW_LOCAL_STUB === '1';
  const ref = env.NEXA_S93_EXPECT_REF;
  if (!ref || !/^[a-z0-9-]{3,40}$/.test(ref)) throw new Refusal('NEXA_S93_EXPECT_REF missing or malformed');
  let u;
  try { u = new URL(c.supabaseUrl); } catch { throw new Refusal('supabaseUrl invalid'); }
  if (stub) {
    if (u.hostname !== '127.0.0.1') throw new Refusal('local stub mode only permits 127.0.0.1');
  } else if (u.protocol !== 'https:' || u.hostname !== `${ref}.supabase.co` || u.port || u.username || u.pathname !== '/') {
    throw new Refusal('project URL does not match NEXA_S93_EXPECT_REF');
  }
  return { base: u.origin, anonKey: c.anonKey, A: c.A, B: c.B, stub };
}

// ---- WAV helpers -------------------------------------------------------------------------------
export function wavInfo(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV');
  let p = 12, byteRate = 0, dataOff = -1, dataLen = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4), len = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(p + 16);
    if (id === 'data') { dataOff = p + 8; dataLen = Math.min(len, buf.length - dataOff); break; }
    p += 8 + len + (len & 1);
  }
  if (!byteRate || dataOff < 0) throw new Error('bad WAV');
  return { byteRate, dataOff, dataLen, seconds: dataLen / byteRate, fmt: buf.subarray(12, dataOff - 8) };
}
export function trimWav(buf, maxSec) {
  const i = wavInfo(buf);
  const keep = Math.min(i.dataLen, Math.floor(maxSec * i.byteRate / 2) * 2);
  const hdr = Buffer.from(buf.subarray(0, i.dataOff));
  const out = Buffer.concat([hdr, buf.subarray(i.dataOff, i.dataOff + keep)]);
  out.writeUInt32LE(out.length - 8, 4);
  out.writeUInt32LE(keep, i.dataOff - 4);
  return out;
}
function toneWav(sec) {
  const rate = 16000, n = rate * sec, d = Buffer.alloc(n * 2);
  for (let k = 0; k < n; k++) d.writeInt16LE(Math.round(Math.sin(k / 20) * 3000), k * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40);
  return Buffer.concat([h, d]);
}
export function makeAudio(env) {
  if (env.NEXA_S93_ALLOW_LOCAL_STUB === '1' && env.NEXA_S93_AUDIO_GEN === 'tone') return trimWav(toneWav(2), LIMITS.maxAudioSeconds);
  const dir = mkdtempSync(join(tmpdir(), 's93-'));
  try {
    let voice = '';
    try {
      const list = execFileSync('say', ['-v', '?'], { encoding: 'utf8' });
      voice = (list.split('\n').find((l) => /pt[_-]BR/i.test(l)) || '').split(/\s{2,}|\s+pt[_-]BR/i)[0].trim();
    } catch { /* say unavailable */ }
    if (!voice) throw new Refusal('no pt-BR macOS voice available (say)');
    const aiff = join(dir, 'a.aiff'), wav = join(dir, 'a.wav');
    execFileSync('say', ['-v', voice, '-o', aiff, SPOKEN_TEXT]);
    execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', aiff, wav]);
    return trimWav(readFileSync(wav), LIMITS.maxAudioSeconds);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---- HTTP --------------------------------------------------------------------------------------
function makeHttp(ctx) {
  return async function http(method, path, { token, headers = {}, body, timeout = LIMITS.httpTimeoutMs, signal } = {}) {
    const h = { apikey: ctx.anonKey, ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    const res = await fetch(ctx.base + path, {
      method, headers: h, body, redirect: 'manual',
      signal: signal || AbortSignal.timeout(timeout),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    return { status: res.status, headers: res.headers, json, bytes: Buffer.byteLength(text), text };
  };
}
const allow = (headers) => Object.fromEntries(HEADERS_ALLOWLIST.filter((k) => headers.get(k) != null).map((k) => [k, headers.get(k)]));
const encIn = (ids) => `in.(${ids.map((i) => `"${i}"`).join(',')})`;
const COLS = 'id,encounter_id,encounter_state,audit_priority,audit_ready_at,updated_at,sync_version,status,user_id';

export function clientPayload(id, encId, userId, n, runTag, now) {
  // Same shape as nexa-encounter-autosave-v18.10.1.js remotePayload(); synthetic fictional text only.
  return {
    id, encounter_id: encId, user_id: userId,
    fields: { queixa_principal: `Sintoma ficticio de teste ${n}`, hda: `Texto sintetico s93 ${n}: nenhum dado real de paciente.`, exame_fisico: 'Sintetico', hipotese_diagnostica: 'Sintetico', conduta: 'Sintetico' },
    status: 'draft', encounter_state: 'draft', protocol_usage: [], audit_priority: 0, audit_ready_at: null,
    consent_recorded_at: null, last_client_saved_at: now, processing_meta: { s93_test: true, run: runTag }, created_at: now,
  };
}

export async function run(env, flags, out = (s) => process.stdout.write(s + '\n')) {
  const t0 = performance.now();
  const report = { ok: false, steps: {}, limits: LIMITS, cost: { cap_usd: LIMITS.costCapUsd, bound: 'UNPROVEN' } };
  const secrets = new Set();
  let ctx, http, tokA = null, tokB = null, userA = null, created = [];
  const runTag = randomBytes(4).toString('hex');
  const paid = { n: 0 };
  const step = async (name, fn) => {
    const s = performance.now();
    try { const r = await fn(); report.steps[name] = { ok: true, ms: Math.round(performance.now() - s), ...r }; return r; }
    catch (e) {
      report.steps[name] = { ok: false, ms: Math.round(performance.now() - s), error: e instanceof Refusal || e?.s93 ? e.message : `${e?.name || 'Error'}` };
      throw e;
    }
  };
  const check = (c, m) => { if (!c) { const e = new Error(m); e.s93 = true; throw e; } };
  try {
    ctx = loadCreds(env);
    [ctx.anonKey, ctx.A.email, ctx.A.password, ctx.B.email, ctx.B.password].forEach((s) => secrets.add(s));
    http = makeHttp(ctx);
    const origin = env.NEXA_S93_ORIGIN || DEFAULT_ORIGIN;
    report.run = runTag;
    report.steps.guard = { ok: true, paid_call_limit: LIMITS.maxPaidCalls, max_rows: LIMITS.maxRows };

    await step('preflight', async () => {
      const r = await http('OPTIONS', FN_PATH, { headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,apikey,content-type,x-nexa-capture-transcript' } });
      const h = allow(r.headers);
      check(r.status < 300, `preflight status ${r.status}`);
      check((h['access-control-allow-headers'] || '').toLowerCase().includes('x-nexa-capture-transcript'), 'capture header not allowed by preflight');
      check(h['access-control-allow-origin'] === origin, 'origin not allowed by preflight');
      return { status: r.status, headers: h };
    });

    const signIn = async (who) => {
      const r = await http('POST', '/auth/v1/token?grant_type=password', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: who.email, password: who.password }) });
      check(r.status === 200 && r.json?.access_token && r.json?.user?.id, `sign-in status ${r.status}`);
      secrets.add(r.json.access_token); if (r.json.refresh_token) secrets.add(r.json.refresh_token);
      return { token: r.json.access_token, uid: r.json.user.id };
    };
    await step('signin', async () => {
      const a = await signIn(ctx.A), b = await signIn(ctx.B);
      tokA = a.token; userA = a.uid; tokB = b.token; secrets.add(a.uid); secrets.add(b.uid);
      check(a.uid !== b.uid, 'A and B are the same account');
      return { distinct_accounts: true };
    });

    const rest = (m, q, tok, o = {}) => http(m, `/rest/v1/consultation_history${q}`, { token: tok, ...o, headers: { 'Content-Type': 'application/json', Prefer: 'return=representation', ...(o.headers || {}) } });
    const now = new Date().toISOString();
    const rows = Array.from({ length: LIMITS.plannedRows }, (_, i) => ({ id: `${PREFIX}${runTag}-${i + 1}`, enc: randomUUID() }));
    check(rows.length <= LIMITS.maxRows, 'row cap');
    let maxRow = 0;

    await step('write', async () => {
      for (const [i, r] of rows.entries()) {
        const p = clientPayload(r.id, r.enc, userA, i + 1, runTag, now);
        maxRow = Math.max(maxRow, Buffer.byteLength(JSON.stringify(p)));
        created.push(r.id); // register BEFORE the request so cleanup covers partial failures
        const res = await rest('POST', `?select=${COLS}`, tokA, { body: JSON.stringify(p), headers: { Accept: 'application/vnd.pgrst.object+json' } });
        check(res.status === 201 && res.json?.id === r.id, `insert status ${res.status}`);
        r.version = Number(res.json.sync_version);
      }
      return { inserted: rows.length };
    });

    await step('readback_ack', async () => {
      const res = await rest('GET', `?select=${COLS}&id=${encIn(created)}&user_id=eq.${userA}`, tokA);
      check(res.status === 200 && Array.isArray(res.json) && res.json.length === rows.length, 'readback count mismatch');
      check(res.json.every((x) => x.updated_at && x.sync_version != null), 'ACK lacks updated_at/sync_version');
      return { rows: res.json.length, durable_ack: true };
    });

    await step('idempotency', async () => {
      const r = rows[0], cas = (v) => rest('PATCH', `?id=eq.${r.id}&user_id=eq.${userA}&sync_version=eq.${v}&select=${COLS}`, tokA, { body: JSON.stringify({ fields: { queixa_principal: 'Sintoma ficticio atualizado', hda: 'Texto sintetico s93 atualizado.' }, last_client_saved_at: new Date().toISOString() }) });
      const base = r.version;
      const first = await cas(base);
      check(first.status === 200 && first.json?.length === 1, 'CAS update did not apply');
      const v1 = Number(first.json[0].sync_version);
      check(v1 === base + 1, 'sync_version not bumped by exactly 1');
      const again = await cas(base); // same expected version re-sent: must be a no-op
      check(again.status === 200 && again.json?.length === 0, 'duplicate CAS write applied');
      const dupIns = await rest('POST', '', tokA, { body: JSON.stringify(clientPayload(r.id, r.enc, userA, 1, runTag, now)) });
      check(dupIns.status === 409 || dupIns.status === 400, `duplicate insert not rejected (${dupIns.status})`);
      // send, drop, resend
      const ac = new AbortController();
      const dropped = http('PATCH', `/rest/v1/consultation_history?id=eq.${rows[1].id}&user_id=eq.${userA}&sync_version=eq.${rows[1].version}`, { token: tokA, signal: ac.signal, headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ fields: { queixa_principal: 'Sintoma ficticio drop' } }) }).catch(() => null);
      setTimeout(() => ac.abort(), 15);
      await dropped;
      const probe = await rest('GET', `?select=${COLS}&id=eq.${rows[1].id}&user_id=eq.${userA}`, tokA);
      const cur = Number(probe.json?.[0]?.sync_version);
      check(cur === rows[1].version || cur === rows[1].version + 1, 'unexpected version after dropped request');
      const resend = await rest('PATCH', `?id=eq.${rows[1].id}&user_id=eq.${userA}&sync_version=eq.${rows[1].version}&select=${COLS}`, tokA, { body: JSON.stringify({ fields: { queixa_principal: 'Sintoma ficticio drop' } }) });
      const fin = await rest('GET', `?select=${COLS}&id=eq.${rows[1].id}&user_id=eq.${userA}`, tokA);
      check(Number(fin.json?.[0]?.sync_version) === rows[1].version + 1, 'resend produced a double application');
      const all = await rest('GET', `?select=id&id=${encIn(created)}`, tokA);
      check(all.json?.length === rows.length, 'duplicate rows after retries');
      return { cas_noop_on_resend: true, duplicate_insert_rejected: true, dropped_then_resent_single_apply: true, dropped_applied_server_side: cur === rows[1].version + 1, resend_rows: resend.json?.length ?? 0, rows: rows.length };
    });

    await step('rls_isolation', async () => {
      const ids = encIn(created);
      const g = await rest('GET', `?select=id&id=${ids}`, tokB);
      const u = await rest('PATCH', `?id=${ids}&select=id`, tokB, { body: JSON.stringify({ fields: { hacked: true } }) });
      const d = await rest('DELETE', `?id=${ids}&select=id`, tokB);
      const gl = await rest('GET', `?select=id&id=like.${PREFIX}*`, tokB);
      check(g.status === 200 && g.json?.length === 0, 'B can read A rows');
      check(u.json?.length === 0 || [401, 403].includes(u.status), 'B updated A rows');
      check(d.json?.length === 0 || [401, 403].includes(d.status), 'B deleted A rows');
      check(gl.json?.length === 0, 'B sees s93 rows by prefix');
      const after = await rest('GET', `?select=id,fields&id=${ids}&user_id=eq.${userA}`, tokA);
      check(after.json?.length === rows.length && !after.json.some((x) => x.fields?.hacked), 'A rows changed after B attempts');
      return { b_read_rows: 0, b_update_effect: 0, b_delete_effect: 0, a_rows_intact: true };
    });

    await step('size_quota', async () => {
      check(maxRow <= LIMITS.maxRowBytes, 'row too large');
      check(created.length <= LIMITS.maxRows, 'too many rows');
      return { max_row_bytes: maxRow, rows: created.length, db_size_probe: 'skipped (not available to clients)' };
    });

    await step('process_consultation', async () => {
      const wav = makeAudio(env);
      const info = wavInfo(wav);
      check(info.seconds <= LIMITS.maxAudioSeconds + 0.01, 'audio over duration cap');
      const call = async () => {
        if (paid.n >= LIMITS.maxPaidCalls) throw Object.assign(new Error('second paid call refused'), { s93: true });
        paid.n += 1;
        const fd = new FormData();
        fd.append('audio', new Blob([wav], { type: 'audio/wav' }), 's93-test.wav');
        fd.append('case_mode', 'upper'); fd.append('style_examples', '[]');
        return http('POST', FN_PATH, { token: tokA, timeout: LIMITS.paidTimeoutMs, body: fd, headers: { Origin: origin, 'x-nexa-capture-transcript': '1', 'x-nexa-encounter-id': rows[0].enc } });
      };
      const res = await call();
      let second = null;
      if (ctx.stub && env.NEXA_S93_TEST_SECOND_CALL === '1') { try { await call(); second = false; } catch { second = true; } }
      const tr = typeof res.json?.transcript === 'string' ? res.json.transcript : '';
      const fields = res.json?.fields && typeof res.json.fields === 'object' ? Object.keys(res.json.fields) : [];
      const r = { audio_seconds: Number(info.seconds.toFixed(2)), audio_bytes: wav.length, paid_calls: paid.n, status: res.status, headers: allow(res.headers),
        transcript_len: tr.length, transcript_sha256: tr ? sha(tr) : null, field_count: fields.length, nonempty_field_count: fields.filter((k) => res.json.fields[k] != null && res.json.fields[k] !== '').length, provider: typeof res.json?.provider === 'string' ? res.json.provider.slice(0, 30) : null,
        error_code: res.status === 200 ? null : (typeof res.json?.error === 'string' && /^[A-Z0-9_]{3,60}$/.test(res.json.error) ? res.json.error : 'non-200') };
      if (second !== null) r.second_paid_call_refused = second;
      report.steps.process_consultation = { ok: false, ...r };
      check(res.status === 200, `process-consultation status ${res.status}`);
      check(tr.length > 0 && fields.length > 0, 'response lacks transcript/fields');
      return r;
    }).catch(() => { /* recorded; continue to cleanup */ });
  } catch (e) {
    if (!(e instanceof Refusal) && !e?.s93 && !report.steps) report.error = e?.name;
    if (e instanceof Refusal) { report.refused = e.message; }
  } finally {
    if (http && tokA && created.length) {
      try {
        await step('cleanup', async () => {
          const d = await http('DELETE', `/rest/v1/consultation_history?id=${encIn(created)}&user_id=eq.${userA}&select=id`, { token: tokA, headers: { Prefer: 'return=representation' } });
          const rem = await http('GET', `/rest/v1/consultation_history?select=id&id=${encIn(created)}`, { token: tokA });
          const left = await http('GET', `/rest/v1/consultation_history?select=id&id=like.${PREFIX}*`, { token: tokA });
          if (rem.json?.length !== 0) { const e = new Error('rows remain after cleanup'); e.s93 = true; throw e; }
          return { deleted: Array.isArray(d.json) ? d.json.length : null, created: created.length, remaining_created: rem.json.length, other_prefixed_left_untouched: Math.max(0, (left.json?.length || 0)) };
        });
      } catch { /* recorded */ }
    }
  }
  report.ok = Object.values(report.steps).every((s) => s.ok !== false) && !report.refused && !!report.steps.cleanup && !!report.steps.process_consultation;
  report.duration_ms = Math.round(performance.now() - t0);
  let text = JSON.stringify(report, null, 2);
  for (const s of secrets) if (s && text.includes(s)) { text = JSON.stringify({ ok: false, error: 'report suppressed: secret marker detected' }); break; }
  out(text);
  return report.ok;
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help || flags.unknown.length) { console.log(planText()); process.exit(flags.unknown.length ? 2 : 0); }
  if (!flags.execute) { console.log(planText()); return; }
  if (!flags.auth) { console.error('REFUSED: --execute requires --i-have-authorization'); process.exit(3); }
  if (!flags.acceptUnproven) { console.error('REFUSED: cost bound is UNPROVEN; pass --accept-unproven-cost to proceed'); process.exit(3); }
  try { process.exit((await run(process.env, flags)) ? 0 : 1); }
  catch { console.error('FAILED'); process.exit(1); }
}
if (import.meta.url === new URL(process.argv[1] ? `file://${process.argv[1]}` : 'file:///').href) await main();
