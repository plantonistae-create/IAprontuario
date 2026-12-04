// Radar 3.3 — builds the structured, versioned Radar consult record from the controller snapshot + analysis state. Pure (no I/O, no clock unless injected).
// Reuses core/lib hashing and the Data/Audit chain kind 'radar'. The Radar is consultive: this record is auxiliary and is never written into the medical record.
import { digestOf, sha256 } from '../lib/util.mjs';
import { validateRadarRecord, RADAR_RECORD_VERSION } from '../schemas/radar-record.mjs';

export const COVERAGE_NOTE = 'Cobertura não é garantia de segurança clínica.';
const ISO = (s, fallback) => (typeof s === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(s) ? s : fallback);
const isCore = (c) => ['comorbidities', 'allergies', 'medicines'].includes(c);

/** Deterministic, append-only change log derived from the record's own content: tampering with an item or the log is detectable by recomputing it. */
export function deriveChangeLog(r) {
  const events = [];
  const push = (at, kind, ref, subject) => events.push({ at, kind, ref, subject });
  for (const q of r.questions) push(q.presented_at, 'question_presented', q.item_id, q);
  for (const x of r.responses) { push(x.at, 'response', x.item_id + '#' + x.seq, x); if (x.pain) push(x.at, 'pain', x.item_id + '#' + x.seq, x.pain); if (x.revisions > 0) push(x.at, 'response_revised', x.item_id, { revisions: x.revisions }); }
  for (const d of r.deferred) push(d.at, 'deferred', d.item_id, d);
  for (const c of r.contradictions) push(c.detected_at, 'contradiction', c.item_id, c);
  for (const c of r.corrections) push(c.at, 'correction', c.item_id, c);
  for (const a of r.alerts) { push(a.first_seen, 'alert', a.alert_id, { ...a, status: undefined, reviewed_at: undefined, reason_digest: undefined, reason_text: undefined }); if (a.status === 'reviewed') push(a.reviewed_at, 'alert_review', a.alert_id, a); }
  push(r.coverage.at, 'coverage', 'coverage', r.coverage);
  events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0) || (a.kind + a.ref < b.kind + b.ref ? -1 : 1));
  let prev = null;
  return events.map((e, i) => { const body = { seq: i + 1, at: e.at, kind: e.kind, ref: e.ref.slice(0, 100), before_digest: prev }; const after = digestOf({ ...body, subject: e.subject }); prev = after; return { ...body, after_digest: after }; });
}

/**
 * @param {{snapshot:object, state:object, meta?:{recordId?:string, consultId?:string, startedAt?:string|null, endedAt?:string|null, evidenceTextAuthorized?:boolean, synthetic?:boolean, model?:{provider:string,model:string,version:string}|null, pipelineVersion?:string, contextLabels?:Record<string,string>, now?:string}}} input
 */
export function buildRadarRecord({ snapshot, state, meta = {} }) {
  if (!snapshot || typeof snapshot.owner !== 'string' || !snapshot.owner) throw new Error('PROFESSIONAL_REQUIRED');
  if (typeof snapshot.encounter !== 'string' || !snapshot.encounter) throw new Error('ENCOUNTER_REQUIRED');
  const now = meta.now || new Date().toISOString(), authorized = meta.evidenceTextAuthorized === true;
  const trace = new Map((snapshot.questionTrace || []).map((q) => [q.id, q]));
  const audit = snapshot.clinicalAudit || [];
  const ledger = snapshot.ledger || {};
  const questions = [...trace.values()].sort((a, b) => a.order - b.order).map((q) => ({ order: q.order, item_id: q.id, concept: q.concept, origin: q.origin || 'engine_rule', pathway: q.pathway || null, priority: q.priority, presented_at: ISO(q.at, now) }));
  let seq = 0; const responses = [], deferred = [], corrections = [], contradictions = [];
  const manualIds = new Set();
  for (const [id, rec] of Object.entries(ledger)) {
    const concept = (trace.get(id) || {}).concept || id.replace(/^conflict:/, '');
    if (id.startsWith('conflict:')) {
      corrections.push({ item_id: id, at: ISO(rec.at, now), previous_digest: digestOf(rec.superseded ?? null), new_digest: digestOf(String(rec.value ?? '')), reason: authorized ? String(rec.value ?? '').slice(0, 240) || null : null });
      contradictions.push({ item_id: id, concept, detected_at: ISO((trace.get(id) || {}).at, ISO(rec.at, now)), resolved: true });
    }
    if (rec.action === 'not_applicable' || rec.action === 'does_not_know') deferred.push({ item_id: id, concept, reason: rec.action, at: ISO(rec.at, now) });
    manualIds.add(id);
    responses.push({
      seq: ++seq, item_id: id, concept, origin: 'physician_manual', validated_by_physician: true, value: String(rec.value ?? '—').slice(0, 400) || '—',
      action: ['not_applicable', 'does_not_know'].includes(rec.action) ? rec.action : 'answer', at: ISO(rec.at, now), uncertainty: rec.action === 'does_not_know' ? 'unknown' : 'none',
      complement: rec.pain?.complement?.text ?? null, evidence_text: null,
      pain: rec.pain ? { qualitative: rec.pain.qualitative || null, numeric: rec.pain.numeric || null, complement: rec.pain.complement?.text || null } : null,
      revisions: (rec.revisions || []).length,
    });
  }
  for (const a of audit) if (a.action === 'deferred' && !deferred.some((d) => d.item_id === a.id)) deferred.push({ item_id: a.id, concept: (trace.get(a.id) || {}).concept || a.id, reason: 'skipped', at: ISO(a.at, now) });
  // automatically recognised (speech/transcript) information: NEVER validated by the physician
  for (const c of (state?.clarified || [])) {
    if (manualIds.has(c.id) || isCore(c.id) && ledger[c.id]) continue;
    const cur = c.currentEvidence || (c.evidence || [])[0] || {};
    responses.push({ seq: ++seq, item_id: String(c.id), concept: String(c.id), origin: 'speech_recognized', validated_by_physician: false, value: `${c.state === 'known_absent' ? 'ausente' : 'presente'}${c.temporal && c.temporal !== 'current' ? ' (' + c.temporal + ')' : ''}`,
      action: 'recognized', at: ISO(cur.at, now), uncertainty: 'none', complement: null, evidence_text: authorized && cur.quote ? String(cur.quote).slice(0, 400) : null, pain: null, revisions: 0 });
  }
  for (const c of (state?.confirm || [])) {
    if (manualIds.has(c.id)) continue;
    const cur = (c.evidence || [])[0] || {};
    responses.push({ seq: ++seq, item_id: String(c.id), concept: String(c.concept || c.id), origin: 'speech_recognized', validated_by_physician: false, value: 'a confirmar', action: 'recognized', at: ISO(cur.at, now), uncertainty: 'uncertain', complement: null, evidence_text: authorized && cur.quote ? String(cur.quote).slice(0, 400) : null, pain: null, revisions: 0 });
    if (c.category === 'contradiction') contradictions.push({ item_id: String(c.id), concept: String(c.concept || c.id), detected_at: ISO((trace.get(c.id) || {}).at, now), resolved: false });
  }
  const reviewedAt = new Map(); for (const a of audit) if (a.action === 'alert_reviewed') reviewedAt.set(a.id, ISO(a.at, now));
  const alerts = (snapshot.alertJournal || []).map((a) => ({ alert_id: a.id, concept: a.concept, status: a.status, first_seen: ISO(a.firstSeen, now), reviewed_at: a.status === 'reviewed' ? (reviewedAt.get(a.id) || ISO(snapshot.at, now)) : null,
    reason_digest: a.reason ? sha256(String(a.reason)) : null, reason_text: authorized && a.reason ? String(a.reason).slice(0, 240) : null }));
  const rec = responses.filter((r) => r.origin === 'speech_recognized' && r.uncertainty === 'none'), man = responses.filter((r) => r.origin === 'physician_manual' && r.action === 'answer');
  const coverage = { clarified: (state?.clarified || []).length + man.length, total: (state?.clarified || []).length + (state?.items || []).length, pending: (state?.items || []).length, deferred: deferred.length,
    unreviewed_alerts: alerts.filter((a) => a.status !== 'reviewed').length, auto_recognized: rec.length, manual_answered: man.length, at: now, note: COVERAGE_NOTE };
  const pr = snapshot.radar?.painRecognized, part = (p) => (p ? { value: p.value, origin: 'speech_recognized', at: now } : null);
  const painRecognized = pr && (pr.qualitative || pr.numeric) ? { qualitative: part(pr.qualitative), numeric: part(pr.numeric), complement: null } : null;
  const pw = snapshot.radar?.pathways || [], labels = meta.contextLabels || {};
  const record = {
    schema_version: RADAR_RECORD_VERSION,
    record_id: meta.recordId || 'rr-' + sha256('radar-record|' + snapshot.encounter + '|' + now).slice(0, 24),
    consult_id: meta.consultId || 'c-' + sha256('radar-consult|' + snapshot.encounter).slice(0, 32), professional_id: snapshot.owner,
    synthetic: meta.synthetic === true, consultive_only: true, writes_to_record: false, evidence_text_authorized: authorized,
    engine: { engine_version: snapshot.radar?.engine || 'unknown', library_id: 'nexa.radar.pathways', library_version: snapshot.radar?.library || '0.0.0', model_provider: meta.model?.provider ?? null, model: meta.model?.model ?? null, model_version: meta.model?.version ?? null, pipeline_version: meta.pipelineVersion || 'radar-controller-3.3' },
    contexts: [...new Set(pw.map((w) => w.context))].map((c) => ({ context: c, label: labels[c] || c })),
    pathways: pw.map((w) => ({ id: w.id, version: w.version })),
    questions, responses, deferred, contradictions, corrections, alerts, coverage, pain_recognized: painRecognized,
    started_at: meta.startedAt ?? null, snapshot_at: now, ended_at: meta.endedAt ?? null, change_log: [],
    eligibility: { evaluation: false, evaluation_grant_id: null, training: false, training_grant_id: null },
  };
  record.change_log = deriveChangeLog(record);
  const v = validateRadarRecord(record);
  if (!v.ok) throw Object.assign(new Error('RADAR_RECORD_INVALID: ' + v.errors.map((e) => e.path + ':' + e.code).join(', ')), { errors: v.errors });
  return record;
}

/** Schema + change-log recomputation (detects tampering with any item or with the log). */
export function verifyRadarRecord(record) {
  const v = validateRadarRecord(record);
  if (!v.ok) return { ok: false, reasons: v.errors.map((e) => e.code) };
  const expected = deriveChangeLog(record);
  if (JSON.stringify(expected) !== JSON.stringify(record.change_log)) return { ok: false, reasons: ['CHANGE_LOG_MISMATCH'] };
  return { ok: true, reasons: [] };
}
