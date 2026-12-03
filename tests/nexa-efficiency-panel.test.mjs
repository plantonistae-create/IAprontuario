import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { efficiencyRequest } from '../nexa-efficiency-panel.mjs';

const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const session = (id) => ({ data: { session: { user: { id }, access_token: 'synthetic-admin-session' } } });
const runtime = (getSession) => ({
  client: { auth: { getSession } },
  supabaseUrl: 'https://nexa-efficiency.example.invalid',
  publishableKey: 'synthetic-public-key',
});

test('finance transport uses the existing session and sends the explicit envelope only', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return Response.json({ budget: { revision: 3 } });
  });
  const request = efficiencyRequest(runtime(async () => session(ADMIN)), () => ADMIN);
  const signal = new AbortController().signal;
  await request({ method: 'GET', range: { start: '2026-11-20', end: '2026-12-01' }, signal });
  const revision = await request({ method: 'PUT', body: { weekly_nusd: 10e9, monthly_nusd: null, expected_revision: 2 }, signal });
  assert.deepEqual(revision, { budget: { revision: 3 } });
  assert.equal(calls[0].url.href, 'https://nexa-efficiency.example.invalid/functions/v1/efficiency-costs?start=2026-11-20&end=2026-12-01');
  assert.deepEqual(calls[0].options.headers, { Authorization: 'Bearer synthetic-admin-session', apikey: 'synthetic-public-key' });
  assert.equal(calls[0].options.cache, 'no-store');
  assert.equal(calls[0].options.signal, signal);
  assert.equal(calls[0].options.body, undefined);
  assert.deepEqual(JSON.parse(calls[1].options.body), { weekly_nusd: 10e9, monthly_nusd: null, expected_revision: 2 });
});

test('missing or changed active identity cannot trigger an administrative request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('UNEXPECTED_FINANCE_TRANSPORT'); });
  const absent = efficiencyRequest(runtime(async () => session(ADMIN)), () => '');
  await assert.rejects(absent({ method: 'GET' }), { status: 403 });
  const mismatch = efficiencyRequest(runtime(async () => session(OTHER)), () => ADMIN);
  await assert.rejects(mismatch({ method: 'GET' }), { status: 403 });
  let active = ADMIN;
  const duringSessionRead = efficiencyRequest(runtime(async () => {
    active = OTHER;
    return session(ADMIN);
  }), () => active);
  await assert.rejects(duringSessionRead({ method: 'GET' }), { status: 403 });
  assert.equal(fetch.mock.callCount(), 0);
});

test('an in-flight response is discarded when the administrative identity changes', async (t) => {
  let active = ADMIN;
  t.mock.method(globalThis, 'fetch', async () => {
    active = OTHER;
    return Response.json({ events: [] });
  });
  const request = efficiencyRequest(runtime(async () => session(ADMIN)), () => active);
  await assert.rejects(request({ method: 'GET' }), { status: 403 });
});

test('rejected financial requests preserve the status and omit the server error body', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ secret: 'sensitive-canary' }, { status: 403 }));
  const request = efficiencyRequest(runtime(async () => session(ADMIN)), () => ADMIN);
  await assert.rejects(request({ method: 'GET' }), (error) =>
    error.status === 403 && error.message === 'FINANCE_REQUEST_FAILED');
});

test('both Auditor navigations share the administrative mount and keep the audit container independent', () => {
  const script = readFileSync(new URL('../nexa-auditor-exact-v18.9.js', import.meta.url), 'utf8');
  assert.equal([...script.matchAll(/<button[^>]+data-ax-view="efficiency"[^>]+hidden[^>]*>/g)].length, 2);
  assert.match(script, /id="axContent"><\/div><section class="nexa-efficiency" id="nexaEfficiencyPanel" hidden/);
  assert.match(script, /p\?\.is_admin===true/);
  assert.match(script, /if\(view==='efficiency'\)return openFinance\(\);resetFinance\(\)/);
});
