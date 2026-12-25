// Contract tests for the NEXA Core views and the radar event schema — SYNTHETIC data only.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { buildViews, verifyChain, payloadDigest, CONTRACT_VERSION } from '../scripts/s103-core-view.mjs';
import { validateRadarEvent } from '../scripts/s103-validate-radar-event.mjs';
const ex = JSON.parse(readFileSync(new URL('../contracts/nexa-core/examples/radar-events.synthetic.json', import.meta.url), 'utf8'));
const SALT = 'synthetic-salt-0123456789';
function chainOf(items, enc = 'aaaaaaaa-0000-4000-8000-000000000001') {
  let parent = null; return items.map(([kind, payload], i) => { const payload_digest = payloadDigest(payload), record_digest = payloadDigest({ kind, payload_digest, parent }); const r = { seq: i + 1, encounter_id: enc, kind, payload, payload_digest, parent_digest: parent, record_digest, recorded_at: '2026-12-02T10:0' + i + ':00Z' }; parent = record_digest; return r; });
}
const base = () => [
  ['transcript_provisional', { text: 'Paciente: estou com tosse.', source: 'realtime_radar_live', text_digest: 'd1' }],
  ['transcript_final', { text: 'Paciente: estou com tosse há três dias.', source: 'server_transcription', text_digest: 'd2' }],
  ['clinical_fields', { fields: { hda: 'Tosse há três dias.' }, fields_digest: 'f1' }],
  ['physician_edit', { field: '*', fields: { hda: 'Tosse produtiva há três dias.' }, before_digest: 'f1', after_digest: 'f2' }],
  ...ex.events.map((e) => ['radar', e]),
  ['radar', { event: 'legacy_snapshot', ledger: {} }],
];
test('every synthetic example event validates against the schema', () => { for (const e of ex.events) assert.deepEqual(validateRadarEvent(e), { ok: true, errors: [] }, e.event); });
test('negative controls: schema rejects AI-as-truth, NSA/does-not-know as negative finding, removal without reason, unknown event', () => {
  const ok = ex.events[2];
  assert.equal(validateRadarEvent({ ...ex.events[0], ai_output_is_clinical_truth: true }).ok, false);
  assert.equal(validateRadarEvent({ ...ok, answer_class: 'does_not_know', clinical_negative: true }).ok, false);
  assert.equal(validateRadarEvent({ ...ok, answer_class: 'not_applicable', clinical_negative: true }).ok, false);
  assert.equal(validateRadarEvent({ schema: 'nexa.radar.event.v2', event: 'suggestion_removed', suggestion_id: 'x', ignored_is_not_incorrect: true }).ok, false);
  assert.equal(validateRadarEvent({ schema: 'nexa.radar.event.v2', event: 'made_up' }).ok, false);
  assert.equal(validateRadarEvent({ ...ex.events[5], ignored_is_not_incorrect: false }).ok, false);
});
test('four views are built from a verified chain, with separated source layers and NO training eligibility anywhere', () => {
  const v = buildViews(chainOf(base()), { digest: payloadDigest, salt: SALT });
  assert.equal(v.contract, CONTRACT_VERSION); assert.match(v.encounter, /^enc_[0-9a-f]{16}$/);
  assert.deepEqual(v.asr.map((x) => x.source_layer), ['original_source_machine_asr', 'original_source_machine_asr']);
  assert.deepEqual(v.clinical.map((x) => x.source_layer), ['ai_generated', 'physician_correction']);
  assert.ok(v.radar.length === ex.events.length && v.radar.some((x) => x.source_layer === 'physician_response') && v.radar.some((x) => x.source_layer === 'explicit_review'));
  assert.deepEqual(v.rejected, [{ seq: 12, reason: 'LEGACY_RADAR_PAYLOAD' }], 'legacy payloads are not silently mixed in');
  for (const row of [...v.asr, ...v.radar, ...v.clinical, ...v.quality]) { assert.equal(row.training_eligible, false); assert.equal(row.label, null); assert.equal(row.adjudication, null); assert.ok(row.blockers.includes('training_not_authorized')); }
  assert.ok(!JSON.stringify(v).includes('aaaaaaaa-0000'), 'no raw encounter id; no owner id field exists');
});
test('quality signals never call an ignored/removed suggestion incorrect and never turn NSA/does-not-know into negatives', () => {
  const v = buildViews(chainOf(base()), { digest: payloadDigest, salt: SALT }), sig = v.quality.map((q) => q.signal);
  assert.ok(sig.some((s) => s.type === 'physician_corrected_earlier_response'));
  assert.ok(sig.some((s) => s.type === 'suggestion_no_longer_shown' && s.implies_incorrect === false));
  assert.ok(sig.some((s) => s.type === 'physician_marked_does_not_know' && s.implies_negative_finding === false));
  assert.ok(v.quality.every((q) => q.source_layer === 'derived_signal' && /not a quality label/.test(q.note)));
});
test('integrity: gaps, reordering, tampered payloads and short salts are refused; minimisation by include', () => {
  const c = chainOf(base());
  assert.equal(verifyChain(c, { digest: payloadDigest }).ok, true);
  assert.throws(() => buildViews(c.filter((r) => r.seq !== 3), { digest: payloadDigest, salt: SALT }), /SEQ_GAP/);
  const t = structuredClone(c); t[4].payload.suggestion_id = 'forged'; assert.throws(() => buildViews(t, { digest: payloadDigest, salt: SALT }), /PAYLOAD_DIGEST_MISMATCH/);
  assert.throws(() => buildViews(c, { digest: payloadDigest, salt: 'short' }), /PSEUDONYM_SALT_REQUIRED/);
  assert.throws(() => buildViews(c, { salt: SALT }), /CHAIN_NOT_VERIFIED/, 'refuses to run without a verification claim');
  assert.ok(buildViews(c, { salt: SALT, serverVerified: true }).radar.length > 0);
  const onlyRadar = buildViews(c, { digest: payloadDigest, salt: SALT, include: ['radar'] }); assert.equal(onlyRadar.asr.length + onlyRadar.clinical.length + onlyRadar.quality.length, 0);
  const a = buildViews(c, { digest: payloadDigest, salt: SALT }).encounter, b = buildViews(c, { digest: payloadDigest, salt: SALT + 'x' }).encounter; assert.notEqual(a, b, 'pseudonym depends on the salt');
});

test('guided Radar entries: free text (typed or heard) is withheld in the Core view; coded values stay', () => {
  const g = (seq, ref, value, detail, origin) => ({ schema: 'nexa.radar.event.v2', event: 'guided_entry', library_id: 'nexa.radar.roteiros', library_version: '1.0.0', seq, at: '2026-12-25T12:00:00.000Z', kind: 'resposta', ref, value, detail, vital_class: null, origin, needs_confirmation: false, revises: null, retracted: false, validated_by_physician: origin === 'physician_manual' });
  const rows = [g(1, 'medic', 'Sim', 'tomo losartana da Maria', 'speech_recognized'), g(2, 'tempo', 'desde que o Joao viajou', null, 'physician_manual'), g(3, 'febre', 'Sim', '38,5 °C', 'physician_manual')];
  const v = buildViews(chainOf(rows.map((payload) => ['radar', payload])), { digest: payloadDigest, salt: SALT }); assert.deepEqual(v.rejected, []);
  assert.deepEqual(v.radar.map((r) => [r.event_payload.value, r.event_payload.detail, r.event_payload.text_withheld, r.source_layer]), [['Sim', null, true, 'ai_generated_local_rule'], [null, null, true, 'physician_response'], ['Sim', '38,5 °C', false, 'physician_response']]);
  assert.ok(!/Maria|Joao/.test(JSON.stringify(v)));
});
