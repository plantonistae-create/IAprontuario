// Radar 3.3 — logical separation of Core data classes and a VERIFIABLE (but disabled-for-real-data) export manifest.
//  A = authorised care data (what the Radar presented/recognised/answered)   B = audit and corrections
//  C = evaluation-eligible entry (never presumed)                            D = training-eligible entry (training is OFF)
// Real-data export is NOT enabled in this batch: only synthetic records can be bundled. Authorization for any future real export must go through
// core/export/authorize.mjs (signed envelope + rights-grant re-check, task 'radar'); nothing here grants rights.
import { digestOf, sha256, canonicalize, isIso } from '../lib/util.mjs';
import { BANNER } from '../schemas/manifests.mjs';
import { verifyRadarRecord } from './record.mjs';
import { splitGuidedClasses } from './guided.mjs';
import { RADAR_GUIDED_VERSION } from '../schemas/radar-record.mjs';
import { authorizeExport } from '../export/authorize.mjs';

export const REAL_EXPORT_ENABLED = false;
export const TRAINING_ENABLED = false;
export const EXPORT_MANIFEST_VERSION = 'nexa-core-radar-export-manifest-v1';

/** Stable pseudonym; the salt stays with the issuer. Protected ids (professional, consult) never appear in C/D or in the manifest. */
export const pseudonymFor = (record, salt) => {
  if (typeof salt !== 'string' || salt.length < 16) throw new Error('PSEUDONYM_SALT_REQUIRED');
  return 'p-' + sha256(['radar-pseudonym', salt, record.professional_id, record.consult_id].join('|')).slice(0, 32);
};

export function splitDataClasses(record, { salt }) {
  if (record.schema_version === RADAR_GUIDED_VERSION) return splitGuidedClasses(record, { salt });
  const pseudonym = pseudonymFor(record, salt);
  const strip = (r) => ({ ...r, evidence_text: record.evidence_text_authorized ? r.evidence_text : null });
  const A = { pseudonym, synthetic: record.synthetic, contexts: record.contexts, pathways: record.pathways, questions: record.questions, responses: record.responses.map(strip), deferred: record.deferred, coverage: record.coverage, pain_recognized: record.pain_recognized };
  const B = { pseudonym, engine: record.engine, alerts: record.alerts, corrections: record.corrections, contradictions: record.contradictions, change_log: record.change_log, started_at: record.started_at, snapshot_at: record.snapshot_at, ended_at: record.ended_at };
  const C = { pseudonym, eligible: record.eligibility.evaluation === true && !!record.eligibility.evaluation_grant_id, grant_id: record.eligibility.evaluation_grant_id, reason: record.eligibility.evaluation ? 'GRANT_PRESENT' : 'NOT_AUTHORIZED_FOR_EVALUATION' };
  const D = { pseudonym, eligible: false, grant_id: null, reason: TRAINING_ENABLED ? (record.eligibility.training ? 'GRANT_PRESENT' : 'NOT_AUTHORIZED_FOR_TRAINING') : 'TRAINING_DISABLED' };
  return { A, B, C, D };
}

export function buildRadarExportManifest(records, { salt, generatedAt = null } = {}) {
  if (!Array.isArray(records) || !records.length) throw new Error('EXPORT_EMPTY');
  const items = records.map((r) => {
    if (r.synthetic !== true) throw new Error(REAL_EXPORT_ENABLED ? 'REAL_EXPORT_REQUIRES_AUTHORIZATION' : 'REAL_EXPORT_DISABLED');
    if (r.schema_version === RADAR_GUIDED_VERSION && generatedAt !== null && !isIso(generatedAt)) throw new Error('MANIFEST_DATE_INVALID');
    if (r.schema_version !== RADAR_GUIDED_VERSION) {
      const v = verifyRadarRecord(r); if (!v.ok) throw new Error('RECORD_UNVERIFIED: ' + v.reasons.join(','));
    }
    const { A, B, C, D } = splitDataClasses(r, { salt });
    return { ...(r.schema_version === RADAR_GUIDED_VERSION ? { record_version: RADAR_GUIDED_VERSION } : {}), pseudonym: A.pseudonym, a_digest: digestOf(A), b_digest: digestOf(B), c: C, d: D };
  });
  const manifest = { schema_version: EXPORT_MANIFEST_VERSION, banner: BANNER, real_export_enabled: REAL_EXPORT_ENABLED, training_enabled: TRAINING_ENABLED, generated_at: generatedAt, record_count: items.length, items };
  return { ...manifest, overall_digest: sha256(canonicalize(manifest)) };
}

/** Recomputes everything from the records: a mismatch in any digest, count or flag fails. */
export function verifyRadarExportManifest(manifest, records, { salt }) {
  const reasons = [];
  if (manifest?.schema_version !== EXPORT_MANIFEST_VERSION) reasons.push('MANIFEST_VERSION');
  if (manifest?.real_export_enabled !== false || manifest?.training_enabled !== false) reasons.push('FLAGS_NOT_DISABLED');
  try {
    const again = buildRadarExportManifest(records, { salt, generatedAt: manifest.generated_at });
    const { overall_digest, ...body } = manifest;
    if (digestOf(body) !== overall_digest || again.overall_digest !== overall_digest) reasons.push('DIGEST_MISMATCH');
    if (again.record_count !== manifest.record_count) reasons.push('COUNT_MISMATCH');
  } catch (e) { reasons.push(String(e.message).split(':')[0]); }
  return { ok: reasons.length === 0, reasons };
}

/** Release a synthetic guided batch from the signed radar chain, with an independent evaluation grant. */
export function exportGuidedRadarBatch({ snapshot, envelope, trust, nonces, expected, grants, salt, now = Date.now() }) {
  if (expected?.environment !== 'synthetic-lab') throw new Error('REAL_EXPORT_DISABLED');
  const records = (snapshot?.chain ?? []).filter((row) => row.kind === 'radar' && row.payload?.schema_version === RADAR_GUIDED_VERSION).map((row) => row.payload);
  const manifest = buildRadarExportManifest(records, { salt, generatedAt: new Date(now).toISOString() });
  const consultId = 'c-' + sha256('radar-consult|' + snapshot.encounterId).slice(0, 32);
  let previous = [];
  for (const record of records) {
    if (record.professional_id !== snapshot.ownerId || record.consult_id !== consultId) throw new Error('RADAR_SCOPE_MISMATCH');
    if (digestOf(record.entries.slice(0, previous.length)) !== digestOf(previous)) throw new Error('RADAR_HISTORY_NOT_APPEND_ONLY');
    previous = record.entries;
  }
  const batch = structuredClone(records.map((record) => splitGuidedClasses(record, { salt })));
  const auth = authorizeExport({ snapshot, envelope, trust, nonces, expected, grants, task: 'radar', purpose: 'evaluation', modality: 'text', source_policy: 'synthetic', now });
  if (!auth.authorized) throw new Error(auth.reasons.join(','));
  return { manifest, batch };
}
