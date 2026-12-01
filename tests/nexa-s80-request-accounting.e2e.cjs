'use strict';
/* S80: request accounting per consultation on the REAL page (fixtures only). LAB/TEST ONLY.
 * Usage: node tests/nexa-s80-request-accounting.e2e.cjs [chromium|webkit|both] [scenario|all] [--assert]
 * Prints JSON counts per scenario/consultation. With --assert, enforces the budgets of fixes that landed (see EXPECT). */
const H = require('./helpers/s80-harness.cjs');
const assert = require('node:assert/strict');
const which = process.argv[2] || 'chromium', only = process.argv[3] || 'all', DOASSERT = process.argv.includes('--assert');
const MIN15 = 900000, MIN5 = 300000;
const watchdog = setTimeout(() => { console.error('s80 exceeded 1500 s'); process.exit(1); }, 1500000); watchdog.unref();
const per = s => s.byKind;
const sum = (c, p) => Object.entries(c).filter(([k]) => k.startsWith(p)).reduce((a, [, v]) => a + v, 0);

const scenarios = {
  // WebRTC works for the whole visit: expected 1 SDP call; transcript line every 20 s; field edit each minute.
  async normal15(ctx) {
    const { page } = ctx; await H.startRecording(page); await H.installClock(page);
    let i = 0; await H.advance(page, MIN15, { step: 2000, onTick: async t => { if (t % 20000 === 0) await H.speak(page, i++); } });
    await page.clock.resume?.().catch(() => {}); return { phase: 'recording', virtual_s: 900, utterances: i };
  },
  // SDP negotiation refused (5xx): page falls back to 8 s chunk mode for the rest of the visit.
  async negotiation5xx(ctx) {
    const { page } = ctx; await H.setRule(page, 'sdp', { status: 503 }); await H.startRecording(page); await H.installClock(page);
    await H.advance(page, MIN15, { step: 2000 }); return { virtual_s: 900 };
  },
  // SDP hangs: 10 s connect timeout -> fallback to chunks (the SDP fetch is aborted).
  async negotiationHang(ctx) {
    const { page } = ctx; await H.setRule(page, 'sdp', { hang: true }); await H.startRecording(page); await H.installClock(page);
    await H.advance(page, MIN5, { step: 2000 }); return { virtual_s: 300 };
  },
  // Data channel closes once every 3 virtual minutes (network flapping) -> fallback.
  async flapping(ctx) {
    const { page } = ctx; await H.startRecording(page); await H.installClock(page);
    await H.advance(page, MIN5, { step: 2000, onTick: async t => { if (t % 180000 === 0) await page.evaluate(() => { const q = window.__qa; q.channels[q.channels.length - 1]?.close(); }); } }); return { virtual_s: 300 };
  },
  // Chunk endpoint answers 5xx for the whole visit: no retry loop may amplify.
  async chunk5xx(ctx) {
    const { page } = ctx; await H.setRule(page, 'sdp', { status: 503 }); await H.setRule(page, 'chunk', { status: 503 }); await H.startRecording(page); await H.installClock(page);
    await H.advance(page, MIN5, { step: 2000 }); return { virtual_s: 300 };
  },
  // Radar endpoint 5xx while WebRTC works.
  async radar5xx(ctx) {
    const { page } = ctx; await H.setRule(page, 'radar', { status: 503 }); await H.startRecording(page); await H.installClock(page);
    let i = 0; await H.advance(page, MIN15 / 3, { step: 2000, onTick: async t => { if (t % 20000 === 0) await H.speak(page, i++); } }); return { virtual_s: 300, utterances: i };
  },
  // Tab hidden/visible 30 times during a 5 min visit.
  async visibility(ctx) {
    const { page } = ctx; await H.startRecording(page); await H.installClock(page);
    let i = 0; await H.advance(page, 300000, { step: 2000, onTick: async t => { if (t % 10000 === 0) { await page.evaluate(() => { for (const s of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s }); document.dispatchEvent(new Event('visibilitychange')); } window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); window.dispatchEvent(new Event('focus')); }); } if (t % 20000 === 0) await H.speak(page, i++); } }); return { virtual_s: 300, cycles: 30 };
  },
  // Double click on start (two clicks within one tick).
  async doubleClick(ctx) {
    const { page } = ctx;
    if (!(await page.locator('#consent').isChecked())) await page.locator('#consent').evaluate(el => { el.checked = true; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.evaluate(() => window.__acc.markEpoch());
    await page.evaluate(() => { const b = document.getElementById('nfStart'); b.click(); b.click(); b.click(); });
    await page.waitForFunction(() => document.getElementById('recBtn')?.classList.contains('recording')); await H.sleep(800);
    return { clicks: 3 };
  },
  // Two consecutive consultations in REAL time (processing needs real timers), ~20 s each, chunk fallback active so cadence is visible per consultation.
  async secondConsultation(ctx) {
    const { page } = ctx; await H.setRule(page, 'sdp', { status: 503 });
    for (let v = 0; v < 2; v++) {
      await H.startRecording(page); await H.sleep(20000);
      await H.finishAndProcess(page); if (v === 0) await H.newConsultation(page);
    }
    await H.sleep(9000); // any leaked fallback loop from visit 1 would keep posting here
    const s = await H.snap(page); return { visits: 2, perEpoch: s.events.reduce((a, e) => { const k = 'epoch' + e.epoch; a[k] = a[k] || {}; const f = e.fn + '/' + e.kind; a[k][f] = (a[k][f] || 0) + 1; return a; }, {}) };
  },
  // Reload in the middle of the recording, then a fresh recording.
  async reload(ctx) {
    const { page } = ctx; await H.startRecording(page); await H.sleep(3000);
    const before = (await H.snap(page)).byKind; await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.currentProf?.clinical_access && document.getElementById('nfStart')); await H.sleep(2500);
    await H.instrument(page); const after = (await H.snap(page)).byKind;
    return { before_reload: before, requests_in_page_after_reload_without_user_action: after };
  },
};

async function runOne(kind, name, port) {
  const ctx = await H.openPage(kind, port, { viewport: { width: 1440, height: 1000 } });
  try {
    await H.instrument(ctx.page);
    const meta = await scenarios[name](ctx);
    // a normal consultation ends; for pure recording scenarios stop the recorder so tails are not counted
    const s = await H.snap(ctx.page);
    return { kind, name, meta, byKind: s.byKind, byOutcome: s.byOutcome, perEpoch: s.byFn, errors: ctx.errors.filter(e => !/ResizeObserver|Non-Error/.test(e)) };
  } finally { await ctx.close(); }
}
(async () => {
  const BACKOFF = process.argv.includes('--backoff');
  const { server, port } = await H.startServer(BACKOFF ? html => html.toString().replace('radarChunkBackoff:false', 'radarChunkBackoff:true') : null);
  const results = [];
  try {
    for (const kind of which === 'both' ? ['chromium', 'webkit'] : [which]) {
      for (const name of Object.keys(scenarios)) {
        if (only !== 'all' && only !== name) continue;
        const r = await runOne(kind, name, port).catch(e => ({ kind, name, error: String(e && e.message || e).slice(0, 300) }));
        r.flagBackoff = BACKOFF; results.push(r); console.log(JSON.stringify(r));
      }
    }
    if (DOASSERT) require('./helpers/s80-expect.cjs').check(results, assert, BACKOFF);
    console.log('S80_ACCOUNTING_DONE');
  } catch (e) { console.error(e && e.stack || e); process.exit(1); } finally { server.close(); }
})();
