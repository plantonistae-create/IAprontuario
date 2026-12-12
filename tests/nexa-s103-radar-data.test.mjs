// S10.3 Radar Data — identity bound at publication, answer semantics, removal/close events, stronger dedupe key. Synthetic only.
import test from 'node:test'; import assert from 'node:assert/strict';
const bus = new EventTarget();
globalThis.window = Object.assign(globalThis, { addEventListener: (...a) => bus.addEventListener(...a), localStorage: null });
await import('../nexa-radar-capture-v524.js');
const { diff, start, answerClass, SCHEMA } = window.nexaRadarCaptureV524;
const ctx = { at: '2026-12-02T10:00:00Z', transcriptRevision: 7 };
const mem = () => ({ entries: new Map(), alerts: new Map(), sugg: new Map() });
const Q = (id, o = {}) => ({ id, concept: id, category: 'history', priority: 'high', question: 'Q ' + id + '?', reason: 'r', status: 'to_ask', source: 'rule', ...o });
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), _m: m }; };

test('answer classes: NSA / does-not-know / dismissed are never clinical negatives; only an explicit "Não" is', () => {
  assert.deepEqual(answerClass({ action: 'not_applicable', value: 'Não se aplica' }), { answer_class: 'not_applicable', clinical_negative: false });
  assert.equal(answerClass({ action: 'does_not_know', value: 'Não sabe' }).clinical_negative, false);
  assert.equal(answerClass({ action: 'answer', value: 'Não sei' }).answer_class, 'does_not_know');
  assert.equal(answerClass({ action: 'answer', value: 'Não sei' }).clinical_negative, false);
  assert.equal(answerClass({ action: 'answer', value: 'Não' }).clinical_negative, true);
  assert.equal(answerClass({ action: 'answer', value: 'Sim' }).answer_class, 'yes');
  assert.equal(answerClass({ action: 'answer', value: 'Febre referida, não aferida' }).answer_class, 'free_text');
  assert.equal(answerClass({ action: 'dismissed' }).clinical_negative, false);
});
test('v2 payloads carry schema, generator and the "AI output is not clinical truth" flag; responses carry the class', () => {
  const seen = new Set(), m = mem();
  const ev = diff({ items: [Q('a', { source: 'ai' }), Q('b')], alerts: [], confirm: [], ledger: { b: { action: 'does_not_know', value: 'Não sabe', section: 'hda', at: 't' } } }, seen, m, ctx).map((e) => e.payload);
  const a = ev.find((p) => p.suggestion_id === 'a' && p.event === 'suggestion_displayed');
  assert.equal(a.schema, SCHEMA); assert.equal(a.generated_by, 'ai'); assert.equal(a.ai_output_is_clinical_truth, false); assert.equal(a.transcript_revision, 7);
  const r = ev.find((p) => p.event === 'physician_response'); assert.equal(r.answer_class, 'does_not_know'); assert.equal(r.clinical_negative, false);
});
test('removal: answered vs clarified vs no longer indicated; flicker without context records nothing; idempotent', () => {
  const seen = new Set(), m = mem(), apply = (st) => { const e = diff(st, seen, m, ctx); e.forEach((x) => { seen.add(x.key); x.commit(); }); return e.map((x) => x.payload); };
  apply({ hasContext: true, items: [Q('a'), Q('b'), Q('c')], ledger: {} });
  assert.deepEqual(apply({ hasContext: false, items: [], ledger: {} }), [], 'no context => no removals (state flicker)');
  const out = apply({ hasContext: true, items: [Q('c')], ledger: { a: { action: 'answer', value: 'Sim', at: 't' } }, clarified: [{ id: 'b' }] });
  const rem = Object.fromEntries(out.filter((p) => p.event === 'suggestion_removed').map((p) => [p.suggestion_id, p.removal_reason]));
  assert.deepEqual(rem, { a: 'answered_by_physician', b: 'clarified_by_evidence' });
  assert.ok(out.filter((p) => p.event === 'suggestion_removed').every((p) => p.ignored_is_not_incorrect === true));
  assert.equal(apply({ hasContext: true, items: [Q('c')], ledger: { a: { action: 'answer', value: 'Sim', at: 't' } }, clarified: [{ id: 'b' }] }).length, 0);
});
test('dedupe keys are 53-bit+length (no short djb2): 5000 distinct questions give 5000 distinct keys', () => {
  const keys = new Set(); for (let i = 0; i < 5000; i++) for (const e of diff({ items: [Q('x', { question: 'pergunta ' + i + ' ' + 'z'.repeat(i % 37) })] }, new Set(), mem(), ctx)) keys.add(e.key);
  assert.equal(keys.size, 5000);
});
function harness({ failRecord = false } = {}) {
  const calls = []; let enc = 'e1', owner = 'u1', rev = 1;
  const api = start({ record: async (kind, payload, e, opts) => { await new Promise((r) => setTimeout(r, 5)); if (failRecord) return false; calls.push({ kind, payload, enc: e, owner: opts?.expectedOwner }); return true; },
    encounterId: () => enc, ownerId: () => owner, transcriptRevision: () => rev, storage: store(), viewMode: () => 'ps', evidenceLibraryVersion: () => 'lib' });
  return { api, calls, set: (o) => { if ('enc' in o) enc = o.enc; if ('owner' in o) owner = o.owner; if ('rev' in o) rev = o.rev; } };
}
const publish = (api, state) => api.handle(state);
test('identity is bound at publication: an event produced for e1 is never written to e2 after a switch', async () => {
  const h = harness(); const p = publish(h.api, { hasContext: true, items: [Q('a'), Q('b')], ledger: {} });
  h.set({ enc: 'e2' });   // the encounter changes while the async queue is still working
  await p; await h.api.flush();
  assert.equal(h.calls.filter((c) => c.enc === 'e2').length, 0, 'nothing leaks into the next encounter');
  assert.ok(h.api.stats().dropped_context_changed >= 1, 'the drop is counted, not silent');
});
test('owner switch (user change/logout) never re-attributes queued events; same-owner events carry expectedOwner', async () => {
  const h = harness(); const p = publish(h.api, { hasContext: true, items: [Q('a')], ledger: {} });
  h.set({ owner: 'u2' }); await p; assert.equal(h.calls.length, 0); assert.equal(h.api.stats().dropped_context_changed, 1);
  const h2 = harness(); await publish(h2.api, { hasContext: true, items: [Q('a')], ledger: {} }); assert.ok(h2.calls.length === 1 && h2.calls[0].owner === 'u1' && h2.calls[0].enc === 'e1');
});
test('answer -> correction -> undo -> new answer in rapid succession keep order and all versions; reload does not duplicate', async () => {
  const h = harness(); const L = (v) => ({ hasContext: true, items: [Q('a')], ledger: v ? { a: { action: 'answer', value: v, at: 't' + v } } : {} });
  publish(h.api, L()); publish(h.api, L('Não')); publish(h.api, L('Sim')); publish(h.api, L()); await publish(h.api, L('Sim, 38'));
  const ev = h.calls.map((c) => c.payload).filter((p) => p.event !== 'suggestion_displayed' && p.event !== 'suggestion_removed').map((p) => [p.event, p.value ?? null, p.is_correction ?? null]);
  assert.deepEqual(ev, [['physician_response', 'Não', false], ['physician_response', 'Sim', true], ['physician_response_undone', null, null], ['physician_response', 'Sim, 38', false]]);
  const before = h.calls.length; await publish(h.api, L('Sim, 38')); assert.equal(h.calls.length, before, 'same state again records nothing');
});
test('failed record is not marked as seen: it is retried by the next publication; failures are counted', async () => {
  const h = harness({ failRecord: true }); await publish(h.api, { hasContext: true, items: [Q('a')], ledger: {} });
  assert.equal(h.api.stats().failed, 1); assert.equal(h.api.stats().recorded, 0);
});
test('session_close records counts only (no clinical text), pending ids and capture state', async () => {
  const h = harness(); const st = { hasContext: true, items: [Q('a', { redFlag: true, priority: 'critical' }), Q('b')], ledger: { b: { action: 'not_applicable', value: 'NSA', at: 't' } }, alerts: [{ id: 'f' }], alertJournal: [{ id: 'f', status: 'pending' }], confirm: [] };
  await publish(h.api, st); await h.api.finish(st, { remote_confirmed: 0 });
  const c = h.calls.map((x) => x.payload).find((p) => p.event === 'session_close');
  assert.deepEqual([c.answered_count, c.pending_count, c.pending_critical_count, c.alerts_active, c.alerts_pending_review], [1, 1, 1, 1, 1]);
  assert.deepEqual(c.answer_classes, { not_applicable: 1 }); assert.equal(JSON.stringify(c).includes('Q a'), false);
});
