'use strict';
/* S80 LAB-ONLY sanitized request accounting. Never imported by the production page.
 * Records ONLY: bounded-enum counters, outcome class, reason enum, coarse timing buckets, a monotonic sequence.
 * Never records: URLs, headers, bodies, tokens, ids, emails, transcripts, SDP, audio, error messages.
 * `create` is fully self-contained so a harness may inject it into a page with `(${create})()`. */
function create(options) {
  const FN = ['realtime-call', 'realtime-radar', 'process-consultation', 'other'];
  const KIND = ['sdp', 'chunk', 'radar', 'process', 'other'];
  const OUTCOME = ['2xx', '4xx', '5xx', 'abort', 'neterr'];
  const REASON = ['none', 'injected_5xx', 'injected_neterr', 'injected_hang'];
  const BUCKETS = [100, 500, 2000, 10000, 20000, Infinity];
  const state = { seq: 0, epochs: 0, counts: {}, buckets: {}, events: [], maxEvents: (options && options.maxEvents) || 5000 };
  const pick = (list, v, d) => (list.includes(v) ? v : d);
  function classifyUrl(u) {
    const s = String(u || '');
    if (s.includes('/functions/v1/realtime-call')) return 'realtime-call';
    if (s.includes('/functions/v1/realtime-radar')) return 'realtime-radar';
    if (s.includes('/functions/v1/process-consultation')) return 'process-consultation';
    return 'other';
  }
  function classifyKind(fn, body) {
    if (fn === 'realtime-call') return typeof FormData !== 'undefined' && body instanceof FormData ? 'chunk' : 'sdp';
    if (fn === 'realtime-radar') return 'radar';
    if (fn === 'process-consultation') return 'process';
    return 'other';
  }
  function outcomeOf(status, err) {
    if (err) return err === 'abort' ? 'abort' : 'neterr';
    return status >= 500 ? '5xx' : status >= 400 ? '4xx' : '2xx';
  }
  function record(entry) {
    const fn = pick(FN, entry.fn, 'other'), kind = pick(KIND, entry.kind, 'other');
    const outcome = pick(OUTCOME, entry.outcome, 'neterr'), reason = pick(REASON, entry.reason, 'none');
    const ms = Number.isFinite(entry.ms) ? Math.max(0, entry.ms) : 0;
    const bucket = BUCKETS.findIndex(b => ms <= b);
    const key = fn + '|' + kind + '|' + outcome + '|' + reason;
    state.counts[key] = (state.counts[key] || 0) + 1;
    const bk = fn + '|' + bucket;
    state.buckets[bk] = (state.buckets[bk] || 0) + 1;
    state.seq += 1;
    if (state.events.length < state.maxEvents) state.events.push({ n: state.seq, epoch: state.epochs, fn, kind, outcome, reason, bucket });
  }
  /* Wrap a fetch function. `inject(fn, kind)` may return {status} | {neterr:true} | {hang:true} | null. */
  function wrapFetch(realFetch, inject, now) {
    const clock = now || (() => Date.now());
    return async function (input, init) {
      const fn = classifyUrl(input && input.url ? input.url : input);
      if (fn === 'other') return realFetch.call(this, input, init);
      const kind = classifyKind(fn, init && init.body);
      const t0 = clock();
      const forced = inject ? inject(fn, kind) : null;
      try {
        if (forced && forced.neterr) { record({ fn, kind, outcome: 'neterr', reason: 'injected_neterr', ms: clock() - t0 }); throw new TypeError('network'); }
        if (forced && forced.hang) {
          const sig = init && init.signal;
          await new Promise((_, rej) => { if (sig) { if (sig.aborted) rej(new DOMException('Aborted', 'AbortError')); sig.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError')), { once: true }); } });
        }
        const res = forced && forced.status ? Response.json({ error: 'injected' }, { status: forced.status }) : await realFetch.call(this, input, init);
        record({ fn, kind, outcome: outcomeOf(res.status), reason: forced && forced.status ? 'injected_5xx' : 'none', ms: clock() - t0 });
        return res;
      } catch (e) {
        if (e && e.name === 'AbortError') record({ fn, kind, outcome: 'abort', reason: forced && forced.hang ? 'injected_hang' : 'none', ms: clock() - t0 });
        else if (!(forced && forced.neterr)) record({ fn, kind, outcome: 'neterr', reason: 'none', ms: clock() - t0 });
        throw e;
      }
    };
  }
  /* Consultation boundary: only an incrementing counter; no encounter id is stored. */
  function markEpoch() { state.epochs += 1; return state.epochs; }
  function snapshot() {
    const byFn = {}, byKind = {}, byOutcome = {};
    for (const [k, v] of Object.entries(state.counts)) {
      const [fn, kind, outcome] = k.split('|');
      byFn[fn] = (byFn[fn] || 0) + v; byKind[fn + '/' + kind] = (byKind[fn + '/' + kind] || 0) + v; byOutcome[outcome] = (byOutcome[outcome] || 0) + v;
    }
    return JSON.parse(JSON.stringify({ total: state.seq, byFn, byKind, byOutcome, counts: state.counts, buckets: state.buckets, events: state.events }));
  }
  function perEpoch() {
    const out = {};
    for (const e of state.events) { const k = 'epoch' + e.epoch; out[k] = out[k] || {}; const f = e.fn + '/' + e.kind; out[k][f] = (out[k][f] || 0) + 1; }
    return out;
  }
  return { wrapFetch, record, markEpoch, snapshot, perEpoch, classifyUrl, classifyKind, ENUMS: { FN, KIND, OUTCOME, REASON } };
}
module.exports = { create };
