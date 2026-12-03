import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReport, campoGrandeDay, convertBrl, exportCSV, exportJSON } from '../nexa-efficiency-report.mjs';

const id = n => `a0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const A = id(101), B = id(102), V = id(201), W = id(202);
const u = 1_000_000_000;
const catalog = 'fixture-price-2026-12';
const charge = (n, extra = {}) => ({ event_id: id(n), doctor_id: A, encounter_id: V,
  occurred_at: '2026-12-02T15:00:00Z',
  provider: 'openai', model: 'tabulated-v1', feature: 'final.transcription', audio_ms: 60_000,
  input_tokens: 200, output_tokens: 40, cached_tokens: 50, billable_requests: 1, attempt_kind: 'initial',
  price_version: catalog, estimated_nusd: 150_000_001, usage_source: 'provider', status: 'success', ...extra });
const scope = { start: '2026-11-28', end: '2026-12-04', complete: true, source: 'synthetic', all_provider_paths: false };
const data = (events, rest = {}) => ({ events, doctors: [{ id: A, name: 'Peri' }, { id: B, name: 'Éder' }],
  budget: { weekly_nusd: 10 * u, monthly_nusd: null, history: [] }, coverage: scope,
  fx: { brl_per_usd: 5.21, source: 'PTAX BCB · sintética', as_of: '2026-12-01' }, ...rest });
const current = { today: '2026-12-03', start: '2026-11-30', end: '2026-12-03' };

test('groups booked dates in Campo Grande across UTC midnight, ISO week, month and a late append', () => {
  assert.equal(campoGrandeDay(new Date('2026-12-01T03:59:59Z')), '2026-11-30');
  assert.equal(campoGrandeDay(new Date('2026-12-01T04:00:00Z')), '2026-12-01');
  const report = buildReport(data([charge(1, { occurred_at: '2026-12-01T04:00:00Z' }),
    charge(2, { occurred_at: '2026-12-01T03:59:59Z' }),
    charge(3, { occurred_at: '2026-11-29T14:00:00Z' })]), { ...current, start: '2026-11-28' });
  assert.equal(report.periods.today.estimated_nusd, null);
  assert.equal(report.periods.week.estimated_nusd, 300_000_002);
  assert.equal(report.periods.month.estimated_nusd, 150_000_001);
  assert.equal(report.periods.accumulated.estimated_nusd, 450_000_003);
  assert.deepEqual(report.timeline.weekly.map(row => row.key), ['2026-11-23', '2026-11-30']);
  assert.deepEqual(report.timeline.monthly.map(row => row.key), ['2026-11-01', '2026-12-01']);
  assert.equal(report.timeline.daily.find(row => row.key === '2026-11-30').events, 1);
  assert.equal(report.timeline.daily.find(row => row.key === '2026-12-01').events, 1);
});

test('deduplicates financial events, scopes consultation identity to physician and preserves retry cost', () => {
  const a = charge(1);
  const b = charge(2, { doctor_id: B });
  const live = charge(3, { feature: 'realtime.transcription', audio_ms: 55_000 });
  const retry = charge(4, { attempt_kind: 'retry', audio_ms: 80_000, status: 'error' });
  const doc = charge(5, { encounter_id: W, feature: 'clinical.documentation', audio_ms: null });
  const report = buildReport(data([a, a, b, live, retry, doc]), { ...current, sort: 'cost' });
  assert.equal(report.coverage.duplicates, 1);
  assert.equal(report.totals.consultations, 3);
  assert.equal(report.totals.events, 5);
  assert.equal(report.totals.transcriptions, 3);
  assert.equal(report.totals.additional, 1);
  assert.equal(report.totals.estimated_nusd, 750_000_005);
  assert.equal(report.totals.audio_ms, 120_000);
  assert.equal(report.totals.charged_audio_ms, 255_000);
  assert.equal(report.consultations[0].doctor, 'Peri');
  assert.equal(report.consultations[0].status, 'error');
  assert.equal(report.consultations[0].details.length, 3);
  assert.equal(report.doctors.length, 2);
  assert.equal(report.doctors[0].share, 0.8);
  assert.equal(report.models[0].estimated_nusd, report.totals.estimated_nusd);
});

test('a WebRTC handshake is retained without inflating observed transcriptions or hiding the known unit cost', () => {
  const connected = charge(2, { feature:'realtime.transcription', audio_ms:null, input_tokens:null, output_tokens:null,
    usage_source:'unreported', estimated_nusd:null, price_version:null, billable_requests:null });
  const report = buildReport(data([charge(1),connected]),current);
  assert.equal(report.totals.events,2);
  assert.equal(report.totals.unpriced,1);
  assert.equal(report.totals.transcriptions,1);
  assert.equal(report.totals.avg_transcription_nusd,150_000_001);
  assert.equal(report.totals.avg_audio_minute_nusd,150_000_001);
  assert.equal(report.budget.week.projected_nusd,null);
});

test('unknown amounts and conflicting IDs stay distinguishable from true zero, and coverage flags corruption', () => {
  const a = charge(1, { estimated_nusd: 0 });
  const incomplete = charge(2, { price_version: null, input_tokens: 30, cached_tokens: 40, billed_nusd: null });
  const conflict = charge(3);
  const report = buildReport(data([a, incomplete, conflict, { ...conflict, estimated_nusd: 2 }, { event_id: 'invalid' }]), current);
  assert.equal(report.totals.unpriced, 1);
  assert.equal(report.totals.estimated_nusd, 0);
  assert.equal(report.totals.billed_nusd, null);
  assert.equal(report.totals.avg_transcription_nusd, null);
  assert.equal(report.totals.avg_consultation_nusd, null);
  assert.equal(report.coverage.conflicting_duplicates, 1);
  assert.equal(report.coverage.invalid, 1);
  assert.equal(report.coverage.complete, false);
  assert.equal(report.consultations[0].details[1].cached_tokens, null);
  assert.equal(report.budget.week.projected_nusd, null);
  assert.equal(buildReport(data([]), current).totals.estimated_nusd, null);
});

test('date, physician, provider, model and feature filters change all rollups and consultation detail', () => {
  const report = buildReport(data([
    charge(1), charge(2, { doctor_id: B, provider: 'another', model: 'another' }),
    charge(3, { feature: 'realtime.radar' }), charge(4, { occurred_at: '2026-11-20T13:00:00Z' }),
  ]), { ...current, doctor: A, provider: 'openai', model: 'tabulated-v1', feature: 'final.transcription',
    start: '2026-12-02', end: '2026-12-02', sort: 'duration' });
  assert.equal(report.totals.estimated_nusd, 150_000_001);
  assert.equal(report.periods.week.complete, false);
  assert.equal(report.budget.week.projected_nusd, null);
  assert.equal(report.budget.week.scope, 'filtered_estimate');
  assert.equal(report.doctors.length, 1);
  assert.equal(report.features.length, 1);
  assert.equal(report.models.length, 1);
  assert.equal(report.consultations[0].details.length, 1);
  assert.equal(report.timeline.daily.length, 1);
  assert.deepEqual(report.options.provider, ['another', 'openai']);
  assert.throws(() => buildReport(data([]), { ...current, start: '2026-12-04' }), /DATE_RANGE/);
});

test('budget thresholds, history, optional monthly and projections from only estimable complete scope', () => {
  let report;
  for (const [amount, threshold] of [[1, null], [5, 50], [8, 80], [10, 100], [12, 100]]) {
    report = buildReport(data([charge(1, { estimated_nusd: amount * u })], { budget: {
      weekly_nusd: 10 * u, monthly_nusd: 35 * u, history: [
        { weekly_nusd: 10 * u, monthly_nusd: 35 * u, changed_at: '2026-12-02T15:00:00Z' },
        { weekly_nusd: 9 * u, changed_at: '2026-12-01T15:00:00Z', note: 'do not export arbitrary input' },
      ],
    }}), current);
    assert.equal(report.budget.week.alert, threshold);
    assert.equal(report.budget.week.remaining_nusd, Math.max(0, (10 - amount) * u));
    assert.equal(report.budget.week.projected_nusd, (amount * u / 4) * 7);
  }
  assert.equal(report.budget.week.exhaustion_date, '2026-12-03');
  assert.equal(report.budget.month.limit_nusd, 35 * u);
  assert.equal(report.budget.history.length, 2);
  assert.equal(report.budget.history[1].note, undefined);
  assert.equal(buildReport(data([], { budget: {} }), current).budget.month.limit_nusd, null);
  const complete = buildReport(data([charge(7, { estimated_nusd: 10 * u }), charge(8, { estimated_nusd: null })]), current);
  assert.equal(complete.budget.week.projected_nusd, null);
  assert.equal(complete.budget.week.alert, 100, 'observed partial amount can already exceed the threshold');
});

test('reconciles explicit invoice rows without allocating provider scope or adding it to estimated totals', () => {
  const invoice = { provider: 'openai', start: '2026-12-01', end: '2026-12-02', billed_nusd: 1 * u,
    source: 'provider_invoice', verified_at: '2026-12-03T13:00:00Z', receipt_sha256: 'a'.repeat(64) };
  const events = [charge(1, { billed_nusd: 140_000_000 }),
    charge(2, { doctor_id: null, encounter_id: null, price_version: null, estimated_nusd: null })];
  const fixture = data(events, { reconciliations: [invoice, invoice] });
  const report = buildReport(fixture, current);
  assert.equal(report.reconciliations.length, 1);
  assert.equal(report.reconciliations[0].attribution, 'provider_only');
  assert.equal(report.totals.estimated_nusd, 150_000_001);
  assert.equal(report.totals.billed_nusd, 140_000_000);
  assert.equal(report.totals.unattributed, 1);
  assert.equal(report.consultations[0].reconciliation, 'reconciled');
  assert.equal(buildReport(fixture, { ...current, doctor: A }).reconciliations.length, 0);
  assert.equal(buildReport(fixture, { ...current, start: '2026-12-02' }).reconciliations.length, 0);
  assert.equal(buildReport(data(events, { reconciliations: [invoice, { ...invoice, start: '2026-12-02' }] }), current).reconciliations.length, 0);
});

test('compares equivalent covered days and refuses a causal total for unequal or unknown dates', () => {
  const after = charge(1, { occurred_at: '2026-12-02T15:00:00Z', estimated_nusd: 2 * u });
  const before = charge(2, { occurred_at: '2026-11-29T15:00:00Z', estimated_nusd: 3 * u });
  const base = { ...current, start: '2026-12-02', end: '2026-12-03', compareStart: '2026-11-28', compareEnd: '2026-11-29' };
  const report = buildReport(data([before, after], { optimization_markers: [{ id: 'radar2', label: 'Cadência Radar',
    before_start: '2026-11-28', before_end: '2026-11-29', after_start: '2026-12-02', after_end: '2026-12-03' }] }), base);
  assert.equal(report.comparison.savings_nusd, u);
  assert.equal(report.comparison.savings_fraction, 1 / 3);
  assert.equal(report.optimization[0].daily_savings_nusd, .5 * u);
  assert.equal(buildReport(data([before, after]), { ...base, compareStart: '2026-11-27' }).comparison.savings_nusd, null);
  assert.equal(buildReport(data([before, after]), { ...base, compareStart: '2026-11-29' }).comparison.savings_nusd, null);
});

test('valid conversions disclose dated source and exports contain financial rows only, with CSV formula protection', () => {
  const custom = charge(1, { transcript: 'DO_NOT_EXPORT', clinical: 'DO_NOT_EXPORT', patient: 'DO_NOT_EXPORT' });
  const report = buildReport(data([custom], { doctors: [{ id: A, name: '=SOMASE(A1)' }] }), current);
  assert.equal(convertBrl(u, report.fx), 5.21);
  assert.equal(convertBrl(null, report.fx), null);
  assert.equal(convertBrl(u, { ...report.fx, as_of: '' }), null);
  const json = exportJSON(report);
  assert.ok(json.includes('nexa.efficiency.report.v1'));
  assert.ok(!json.includes('DO_NOT_EXPORT'));
  const csv = exportCSV(report);
  assert.ok(csv.includes('"\'=SOMASE(A1)"'));
  assert.ok(csv.includes('"0.150000001"'));
  assert.ok(csv.includes('2026-12-01'));
  assert.ok(!csv.includes('DO_NOT_EXPORT'));
  assert.match(csv, /^\ufeff"Tipo"/u);
});

test('unassigned ledger rows remain inspectable and CSV preserves exact cents and nanos near the integer limit', () => {
  const row = charge(1, { encounter_id: null, audio_ms: null, estimated_nusd: Number.MAX_SAFE_INTEGER });
  const report = buildReport(data([row]), current);
  assert.equal(report.totals.unattributed_nusd, Number.MAX_SAFE_INTEGER);
  assert.equal(report.totals.avg_audio_minute_nusd, null);
  assert.equal(report.unassigned_events[0].doctor, 'Peri');
  assert.equal(report.unassigned_events[0].encounter_id, null);
  const csv = exportCSV(report);
  assert.ok(csv.includes('evento sem atribuição completa'));
  assert.ok(csv.includes('"9007199.254740991"'));
});
