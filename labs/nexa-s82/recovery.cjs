'use strict';
const { chromium, webkit } = require('playwright-core');
const { createServer } = require('node:http');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

const root = resolve(__dirname, '../..');
const fixture = readFileSync(join(root, 'tests/browser-fixture.js'), 'utf8');
const html = readFileSync(join(root, 'index.html'), 'utf8')
  .replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g, '')
  .replace('<head>', '<head><script>' + fixture + '</script>');
const urlKey = 'nexa-s82-recovery-fixture';
const actor = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const a = '9fd9f638-5c41-4611-8dbb-1e4860000001';
const b = '9fd9f638-5c41-4611-8dbb-1e4860000002';
const session = '9fd9f638-5c41-4611-8dbb-1e4860000003';
const [engine, input] = process.argv.slice(2);
if (!['chromium', 'webkit'].includes(engine) || !input) throw Error('USAGE: recovery.cjs chromium|webkit synthetic.wav');
const audio = readFileSync(input);
if (audio.length < 2 || audio.length > 4_000_000 || audio.toString('ascii', 0, 4) !== 'RIFF') throw Error('SYNTHETIC_WAV_REQUIRED');
const audioHash = createHash('sha256').update(audio).digest('hex');
const original = 'S82 transcrição sintética original da consulta A. Nego febre.';
const transcriptHash = createHash('sha256').update(original).digest('hex');
const backend = new Map();
const attempted = [];
let lostAcknowledgement = false;
const server = createServer(async (req, res) => {
  if (req.url === '/__capture' && req.method === 'POST') {
    const send = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    let bytes = '';
    for await (const chunk of req) {
      bytes += chunk;
      if (bytes.length > 32_768) return send(413, {});
    }
    try {
      const { id, op, event } = JSON.parse(bytes);
      attempted.push({ op, validId: [a, b].includes(id) });
      if (![a, b].includes(id)) return send(403, {});
      const chain = backend.get(id) ?? [];
      if (op === 'read') return send(200, chain);
      if (op === 'verify') return send(200, { valid: chain.every((e, i) => e.seq === i + 1) });
      if (op !== 'append' || event.seq !== chain.length + 1) return send(409, {});
      const row = { ...event, record_digest: createHash('sha256').update(JSON.stringify(event)).digest('hex') };
      chain.push(row);
      backend.set(id, chain);
      if (!lostAcknowledgement) { lostAcknowledgement = true; return send(503, {}); }
      return send(200, { ...row, appended: true });
    } catch { return send(400, {}); }
  }
  const path = req.url.split('?')[0];
  if (path === '/' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/html;charset=utf-8' }).end(html);
  } else if (req.method === 'GET' && /^\/[A-Za-z0-9_.-]+\.(js|css|png)$/.test(path)) {
    try {
      const body = readFileSync(join(root, path.slice(1)));
      const type = path.endsWith('.js') ? 'application/javascript' : path.endsWith('.css') ? 'text/css' : 'image/png';
      res.writeHead(200, { 'content-type': type }).end(body);
    } catch { res.writeHead(404).end(); }
  } else { res.writeHead(404).end(); }
});

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const profile = mkdtempSync(join(tmpdir(), urlKey));
  const launch = () => ({ chromium, webkit }[engine]).launchPersistentContext(profile, {
    headless: true, serviceWorkers: 'block',
    ...(engine === 'chromium' ? { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] } : {}),
  });
  let context;
  async function open() {
    await context.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.goto(origin);
    await page.waitForFunction(() => window.currentProf?.clinical_access && window.nexaAudioCheckpointP0 && window.nexaCaptureV516);
    await page.evaluate(() => {
      async function transport(id, op, event) {
        const response = await fetch('/__capture', { method: 'POST', body: JSON.stringify({ id, op, event }) });
        if (!response.ok) throw Error('FIXTURE_HTTP_' + response.status);
        return response.json();
      }
      window.nexaCaptureV516.configure({
        owner: () => window.currentProf.id,
        transport: {
          readChain: (id) => transport(id, 'read'),
          verifyChain: (id) => transport(id, 'verify'),
          append: (id, kind, payload, seq) => transport(id, 'append', { seq, kind, payload }),
        },
      });
    });
    return page;
  }
  const args = { ownerId: actor, encounterId: a, sessionId: session };
  try {
    context = await launch();
    let page = await open();
    const exception = page.waitForEvent('pageerror');
    await page.evaluate(() => { setTimeout(() => { throw Error('S82_EXPECTED_JS_EXCEPTION'); }, 0); });
    assert.match((await exception).message, /S82_EXPECTED_JS_EXCEPTION/);
    const stored = await page.evaluate(async ([scope, encoded, text, expectedHash]) => {
      const vault = window.nexaAudioCheckpointP0;
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      await vault.begin({ ...scope, mime: 'audio/wav' });
      const half = Math.floor(bytes.length / 2);
      const first = { ...scope, sequence: 0, blob: new Blob([bytes.slice(0, half)]) };
      const second = { ...scope, sequence: 1, blob: new Blob([bytes.slice(half)]) };
      await vault.append(first);
      const add = IDBObjectStore.prototype.add;
      let rejected = false;
      IDBObjectStore.prototype.add = function (...argv) {
        if (this.name === 'chunks') throw new DOMException('S82_FIXTURE_WRITE', 'QuotaExceededError');
        return add.apply(this, argv);
      };
      try { await vault.append(second); } catch (e) { rejected = e.name === 'QuotaExceededError'; }
      finally { IDBObjectStore.prototype.add = add; }
      const prefix = (await vault.recover(scope)).chunks;
      await vault.append(second);
      const retry = await vault.append(second);
      const done = await vault.finalize({ ...scope, expectedChunkCount: 2 });
      const capture = window.nexaCaptureV516;
      const queued = await capture.record('transcript_final', { text, text_digest: expectedHash, training_label: false }, { encounterId: scope.encounterId });
      return { rejected, prefix, duplicate: retry.duplicate, chunks: done.chunks, queued };
    }, [args, audio.toString('base64'), original, transcriptHash]);
    assert.deepEqual(stored, { rejected: true, prefix: 1, duplicate: true, chunks: 2, queued: true });
    let firstRetry = [];
    for (let attempt = 0; attempt < 30; attempt++) {
      firstRetry = await page.evaluate(() => window.nexaCaptureV516.pending());
      if (backend.get(a)?.length === 1 && firstRetry.some((r) => r.attempts > 0)) break;
      await new Promise((done) => setTimeout(done, 25));
    }
    assert.ok(firstRetry.some((r) => r.attempts > 0), 'first ambiguous write was not observed');
    assert.equal(backend.get(a)?.length, 1, JSON.stringify({ pending: firstRetry.map(({ lastError }) => lastError), attempted }));
    await context.setOffline(true);
    assert.equal(await page.evaluate(async () => {
      try { await fetch('/__capture', { method: 'POST' }); return false; }
      catch { return true; }
    }), true, 'client actually cannot reach its fixture transport while offline');
    if (engine === 'chromium') {
      const cdp = await context.newCDPSession(page);
      const crashed = page.waitForEvent('crash', { timeout: 5000 });
      void cdp.send('Page.crash').catch(() => {});
      await crashed;
    }
    await page.close({ runBeforeUnload: false });
    await context.close();
    context = await launch();
    page = await open();
    const local = await page.evaluate(async ([scope, other]) => {
      const vault = window.nexaAudioCheckpointP0;
      const recovered = await vault.recover(scope);
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await recovered.blob.arrayBuffer()))]
        .map((b) => b.toString(16).padStart(2, '0')).join('');
      let crossDenied = false;
      try { await vault.recover({ ...scope, encounterId: other }); } catch (e) { crossDenied = e.message === 'AUDIO_SESSION_NOT_OWNED'; }
      return { hash, chunks: recovered.chunks, crossDenied, pending: await window.nexaCaptureV516.pending() };
    }, [args, b]);
    assert.equal(local.hash, audioHash);
    assert.equal(local.chunks, 2);
    assert.equal(local.crossDenied, true);
    assert.equal(local.pending.length, 1);
    await page.evaluate(() => window.nexaCaptureV516.pump());
    assert.equal(await page.evaluate(async () => (await window.nexaCaptureV516.pending()).length), 0);
    await page.reload();
    await page.waitForFunction(() => !!window.nexaAudioCheckpointP0);
    const readback = backend.get(a);
    assert.equal(readback.length, 1);
    assert.equal(readback[0].payload.text_digest, transcriptHash);
    assert.equal(readback[0].payload.text, original);
    assert.equal(backend.has(b), false);
    console.log(JSON.stringify({ engine, js_exception: 'observed', persistence_failure: 'observed', tab_end: engine === 'chromium' ? 'renderer_crash' : 'closed_without_beforeunload',
      browser_process_restart: true, network_offline: true, reload: true, audio_chunks: local.chunks, audio_sha256_matches: true,
      transcript_sha256_matches: true, isolated_encounter: true, backend_transcript_count: 1, backend: 'loopback_mock' }));
  } finally {
    if (context) await context.close().catch(() => {});
    await new Promise((done) => server.close(done));
    rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
