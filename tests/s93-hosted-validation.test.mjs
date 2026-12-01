import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startStub, MARK } from './helpers/s93-stub-server.mjs';

const SCRIPT = new URL('../scripts/s93-hosted-validation.mjs', import.meta.url).pathname;
const NODE = process.execPath;
const EXEC = ['--execute', '--i-have-authorization', '--accept-unproven-cost'];

function runHarness(args, env) {
  return new Promise((resolve) => {
    const p = spawn(NODE, [SCRIPT, ...args], { env: { PATH: process.env.PATH, ...env } });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
    p.on('close', (code) => resolve({ code, out, err }));
  });
}
function creds(stub, mode = 0o600, over = {}) {
  const d = mkdtempSync(join(tmpdir(), 's93t-')); const f = join(d, 'c.json');
  writeFileSync(f, JSON.stringify({ supabaseUrl: stub.url, anonKey: MARK.anon, A: { email: MARK.emailA, password: MARK.pwA }, B: { email: MARK.emailB, password: MARK.pwB }, ...over }));
  chmodSync(f, mode); return { f, d };
}
const baseEnv = (f, extra = {}) => ({ NEXA_S93_CREDS_FILE: f, NEXA_S93_EXPECT_REF: 'stubref', NEXA_S93_ALLOW_LOCAL_STUB: '1', NEXA_S93_AUDIO_GEN: 'tone', ...extra });
const noSecrets = (s) => Object.values(MARK).forEach((m) => assert.ok(!s.includes(m), `leak: ${m}`));
const seed = (stub) => {
  const [a, b] = Object.values(stub.users);
  stub.st.rows.push({ id: 'real-a-1', encounter_id: 'e-real-a', user_id: a.id, sync_version: 3, fields: {} },
    { id: 'real-b-1', encounter_id: 'e-real-b', user_id: b.id, sync_version: 1, fields: {} },
    { id: 's93-test-old-other-run', encounter_id: 'e-old', user_id: a.id, sync_version: 1, fields: {} });
};

test('dry-run prints plan, no network, no creds read', async () => {
  const stub = await startStub();
  const r = await runHarness([], { NEXA_S93_CREDS_FILE: '/nonexistent', NEXA_S93_ALLOW_LOCAL_STUB: '1' });
  assert.equal(r.code, 0); assert.match(r.out, /PLAN/); assert.match(r.out, /UNPROVEN/);
  assert.equal(stub.st.networkHits, 0); await stub.close();
});

test('--execute without authorization flag is refused; unproven cost needs explicit flag', async () => {
  const stub = await startStub(); const { f, d } = creds(stub);
  let r = await runHarness(['--execute', '--accept-unproven-cost'], baseEnv(f));
  assert.equal(r.code, 3); assert.match(r.err, /i-have-authorization/);
  r = await runHarness(['--execute', '--i-have-authorization'], baseEnv(f));
  assert.equal(r.code, 3); assert.match(r.err, /UNPROVEN/);
  assert.equal(stub.st.networkHits, 0); rmSync(d, { recursive: true }); await stub.close();
});

test('creds file with group/world access is refused without network', async () => {
  const stub = await startStub(); const { f, d } = creds(stub, 0o644);
  const r = await runHarness(EXEC, baseEnv(f));
  assert.notEqual(r.code, 0); assert.match(r.out, /0600/); assert.equal(stub.st.networkHits, 0); noSecrets(r.out + r.err);
  rmSync(d, { recursive: true }); await stub.close();
});

test('wrong project ref is refused without network (real-mode host rule)', async () => {
  const stub = await startStub(); const { f, d } = creds(stub, 0o600, { supabaseUrl: 'https://otherref.supabase.co' });
  let r = await runHarness(EXEC, { NEXA_S93_CREDS_FILE: f, NEXA_S93_EXPECT_REF: 'expectedref' });
  assert.match(r.out, /does not match NEXA_S93_EXPECT_REF/);
  const c2 = creds(stub, 0o600, { supabaseUrl: 'https://expectedref.supabase.co.evil.test' });
  r = await runHarness(EXEC, { NEXA_S93_CREDS_FILE: c2.f, NEXA_S93_EXPECT_REF: 'expectedref' });
  assert.match(r.out, /does not match/);
  const c3 = creds(stub); r = await runHarness(EXEC, { NEXA_S93_CREDS_FILE: c3.f, NEXA_S93_EXPECT_REF: 'expectedref' }); // stub URL w/o stub mode
  assert.match(r.out, /does not match/);
  assert.equal(stub.st.networkHits, 0); await stub.close();
});

test('happy path: ACK, idempotency, RLS isolation, cleanup only s93 rows of this run, one paid call, no secrets', async () => {
  const stub = await startStub(); seed(stub); const { f, d } = creds(stub);
  const r = await runHarness(EXEC, baseEnv(f));
  assert.equal(r.code, 0, r.out + r.err);
  const rep = JSON.parse(r.out);
  assert.equal(rep.ok, true);
  for (const s of ['preflight', 'signin', 'write', 'readback_ack', 'idempotency', 'rls_isolation', 'size_quota', 'process_consultation', 'cleanup']) assert.equal(rep.steps[s].ok, true, s);
  assert.equal(rep.steps.rls_isolation.b_read_rows, 0);
  assert.equal(rep.steps.process_consultation.paid_calls, 1);
  assert.ok(rep.steps.process_consultation.transcript_len > 0);
  assert.match(rep.steps.process_consultation.transcript_sha256, /^[0-9a-f]{64}$/);
  assert.equal(stub.st.fnCalls, 1);
  assert.equal(stub.st.fnHeaders[0].capture, '1'); assert.equal(stub.st.fnHeaders[0].ctype, 'multipart/form-data');
  assert.equal(stub.st.optionsSeen, 1);
  assert.deepEqual(stub.st.rows.map((x) => x.id).sort(), ['real-a-1', 'real-b-1', 's93-test-old-other-run']);
  assert.equal(rep.steps.cleanup.remaining_created, 0); assert.equal(rep.steps.cleanup.other_prefixed_left_untouched, 1);
  assert.ok(!r.out.includes('transcricao ficticia')); // clinical text never reported
  noSecrets(r.out + r.err); rmSync(d, { recursive: true }); await stub.close();
});

test('idempotent re-send and dropped connection never double-apply', async () => {
  const stub = await startStub(); stub.st.dropFirstPatch = true; const { f, d } = creds(stub);
  const r = await runHarness(EXEC, baseEnv(f));
  const rep = JSON.parse(r.out);
  assert.equal(rep.steps.idempotency.ok, true, r.out);
  assert.equal(rep.steps.idempotency.cas_noop_on_resend, true);
  assert.equal(rep.steps.idempotency.dropped_then_resent_single_apply, true);
  assert.equal(stub.st.rows.length, 0); rmSync(d, { recursive: true }); await stub.close();
});

test('second paid call is refused (stub saw exactly one)', async () => {
  const stub = await startStub(); const { f, d } = creds(stub);
  const r = await runHarness(EXEC, baseEnv(f, { NEXA_S93_TEST_SECOND_CALL: '1' }));
  const rep = JSON.parse(r.out);
  assert.equal(rep.steps.process_consultation.second_paid_call_refused, true);
  assert.equal(stub.st.fnCalls, 1); rmSync(d, { recursive: true }); await stub.close();
});

test('function failure still runs cleanup and leaves no s93 rows', async () => {
  const stub = await startStub(); stub.st.fnFail = true; const { f, d } = creds(stub);
  const r = await runHarness(EXEC, baseEnv(f)); // stub returns 500 on the paid call; no retry, cleanup still runs
  const rep = JSON.parse(r.out);
  assert.equal(rep.ok, false); assert.equal(stub.st.fnCalls, 1); assert.equal(rep.steps.cleanup.ok, true);
  assert.equal(stub.st.rows.length, 0); noSecrets(r.out + r.err);
  rmSync(d, { recursive: true }); await stub.close();
});
