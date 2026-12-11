'use strict';
/* S80 request-accounting harness. REAL page, synthetic fixtures (tests/browser-fixture.js) stand in for Supabase/OpenAI. LAB/TEST ONLY.
 * Virtual time: Playwright page.clock after boot; the page's own timers (8 s chunk loop, 10 s connect timeout, 1.5 s radar throttle) fire on the fake clock. */
const { chromium, webkit } = require('playwright');
const fs = require('fs'), http = require('http'), path = require('path');
const root = path.resolve(__dirname, '..', '..');
const fixture = fs.readFileSync(path.join(root, 'tests', 'browser-fixture.js'), 'utf8');
const accSource = fs.readFileSync(path.join(root, 'labs', 'nexa-cost', 's80-request-accounting.LAB-ONLY.cjs'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const syntheticMic = () => { const fake = async () => { const c = new (window.AudioContext || window.webkitAudioContext)(); (window.__ctxs = window.__ctxs || []).push(c); c.resume().catch(() => {}); const o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); return d.stream; }; try { Object.defineProperty(MediaDevices.prototype, 'getUserMedia', { value: fake, configurable: true, writable: true }); } catch {} try { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: fake, configurable: true, writable: true }); } catch {} };

function startServer(htmlTransform) {
  const server = http.createServer((req, res) => {
    let file = decodeURIComponent(req.url.split('?')[0]); if (file === '/') file = '/index.html';
    const full = path.join(root, file); if (!full.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    try {
      let body = fs.readFileSync(full);
      if (file === '/index.html') {
        body = require('./pilot.cjs').apply(body.toString()).replace(/<script[^>]+src="https:\/\/[^"]*supabase[^"]*"[^>]*><\/script>/g, '').replace('<head>', '<head><script>' + fixture + '</script>');
        if (htmlTransform) body = htmlTransform(body);
      }
      res.setHeader('Content-Type', file.endsWith('.html') ? 'text/html' : file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'application/octet-stream');
      res.end(body);
    } catch { res.writeHead(404).end(); }
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port })));
}

async function openPage(kind, port, { viewport = { width: 1440, height: 1000 }, context } = {}) {
  const launcher = kind === 'webkit' ? webkit : chromium;
  const browser = context?.browser || await launcher.launch(kind === 'webkit' ? { headless: true } : { headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext(kind === 'webkit' ? { viewport } : { viewport, permissions: ['microphone'] });
  const page = await ctx.newPage(); page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  if (kind === 'webkit') await page.addInitScript(syntheticMic);
  // accounting module is injected BEFORE page scripts; fetch wrapping happens after the fixture installed its fetch
  await page.addInitScript('window.__s80Src=function(){var module={exports:{}};'+accSource+';return module.exports.create();};');
  const pump = (async () => { while (!page.isClosed()) { await page.evaluate(() => Promise.all((window.__ctxs || []).map(c => c.resume().catch(() => {})))).catch(() => {}); await sleep(250); } })();
  await page.goto('http://127.0.0.1:' + port, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.currentProf?.clinical_access && window.nexaEncounterAutosave18101 && document.getElementById('nfStart'));
  if (await page.locator('#nexaNewCaseBtn').isVisible()) await page.locator('#nexaNewCaseBtn').click();
  await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'consult' && !!window.nexaEncounterAutosave18101.currentEncounterId());
  return { browser, ctx, page, errors, kind, close: async () => { await ctx.close().catch(() => {}); await browser.close().catch(() => {}); } };
}

/* Install accounting + injection controls in the page (after boot). `rules` is mutable from the harness via page.evaluate. */
async function instrument(page) {
  await page.evaluate(() => {
    const acc = window.__s80Src();
    window.__acc = acc; window.__rules = { sdp: null, chunk: null, radar: null, process: null };
    const real = window.fetch.bind(window);
    window.fetch = acc.wrapFetch(real, (fn, kind) => { const r = window.__rules[kind]; return typeof r === 'function' ? r() : r; }, () => Date.now());
  });
}
/* Fake clock; the waveform rAF loop is coarsened (cosmetic canvas only) so virtual minutes cost little real time. */
const installClock = async page => { await page.clock.install(); await page.evaluate(() => { window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 500); }); };
const snap = page => page.evaluate(() => window.__acc.snapshot());
const setRule = (page, kind, rule) => page.evaluate(([k, r]) => { window.__rules[k] = r; }, [kind, rule]);

async function startRecording(page) {
  if (!(await page.locator('#consent').isChecked())) await page.locator('#consent').evaluate(el => { el.checked = true; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.evaluate(() => window.__acc.markEpoch());
  await page.locator('#nfStart').click();
  await page.waitForFunction(() => document.getElementById('recBtn')?.classList.contains('recording'));
}
async function advance(page, virtualMs, { step = 2000, real = 40, onTick } = {}) {
  let done = 0;
  while (done < virtualMs) { const s = Math.min(step, virtualMs - done); await page.clock.runFor(s); done += s; if (onTick) await onTick(done); await sleep(real); }
}
const UTTER = ['Paciente com dor de cabeça há três dias.', 'Nega febre e vômitos.', 'Refere uso de dipirona sem melhora.', 'Pressão arterial cento e vinte por oitenta.', 'Sem alergias conhecidas.', 'Nega comorbidades.'];
const speak = (page, i) => page.evaluate(([i, t]) => { const q = window.__qa; const ch = q.channels[q.channels.length - 1]; ch?.receive?.({ data: JSON.stringify({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'u' + i, transcript: t }) }); }, [i, UTTER[i % UTTER.length] + ' ' + i]);
async function finishAndProcess(page) {
  await page.locator('#nfTopEnd:visible,#nfFinish:visible').first().click();
  await page.waitForFunction(() => !document.getElementById('processBtn').disabled && /pront[oa] para transcrever/i.test(document.getElementById('status')?.textContent || ''));
  await page.locator('#nfTopProcess:visible,#nfProcess:visible').first().click();
  await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'review' && /cefaleia/i.test(document.querySelector('.field[data-key="hda"] textarea')?.value || ''));
}
async function newConsultation(page) {
  for (let t = 0; t < 30; t++) { await page.locator('#resetBtn').evaluate(el => el.click()); if (await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'consult' && !document.querySelector('.field[data-key="hda"] textarea')?.value, null, { timeout: 700 }).then(() => true).catch(() => false)) break; }
  await page.waitForFunction(() => document.body.dataset.nexaClinicalPhase === 'consult' && !document.querySelector('.field[data-key="hda"] textarea')?.value);
}
const fmt = s => { const c = {}; for (const [k, v] of Object.entries(s.byKind)) c[k] = v; return c; };
module.exports = { installClock, startServer, openPage, instrument, snap, setRule, startRecording, advance, speak, finishAndProcess, newConsultation, sleep, fmt, UTTER };
