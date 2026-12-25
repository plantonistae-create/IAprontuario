// NEXA S10.3 — builds the four NEXA Core VIEWS (ASR / RADAR / CLINICAL / QUALITY) from one encounter's verified M2 chain. Pure, offline, synthetic-tested.
// It is a CONTRACT adapter, not a training pipeline: every output row is training_eligible=false, label=null, adjudication=null. Eligibility is decided elsewhere
// (attested human review + rights per tuple + trainingAuthorized). Identifiers are pseudonymised with a caller-supplied salt; no owner id is ever emitted.
import { createHash } from 'node:crypto';
import { validateRadarEvent } from './s103-validate-radar-event.mjs';
import { minimizeGuidedValue } from '../core/radar/guided.mjs';
export const CONTRACT_VERSION = 'nexa.core.views.v1';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const stable = (v) => (Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v));
export const payloadDigest = (p) => sha(stable(p));
const ELIGIBILITY = Object.freeze({ training_eligible: false, label: null, adjudication: null, blockers: ['training_not_authorized', 'no_attested_human_review', 'no_rights_tuple'] });
/** Continuity (seq 1..n, parent links) is always checked. Payload digests are recomputed only when the caller supplies the digest function that matches the producer
 *  (the server's chain uses PostgreSQL jsonb text); otherwise the caller must assert that the SERVER verified the chain (nexa_capture_verify_chain valid=true). */
export function verifyChain(chain, { digest } = {}) {
  let parent = null;
  for (const [i, r] of chain.entries()) {
    if (r.seq !== i + 1) return { ok: false, error: `SEQ_GAP at index ${i}` };
    if ((r.parent_digest ?? null) !== parent && !(i === 0 && /^0*$/.test(String(r.parent_digest ?? '')))) return { ok: false, error: `PARENT_MISMATCH at seq ${r.seq}` };
    if (digest && r.payload_digest !== digest(r.payload)) return { ok: false, error: `PAYLOAD_DIGEST_MISMATCH at seq ${r.seq}` };
    parent = r.record_digest;
  }
  return { ok: true };
}
const base = (r, enc) => ({ contract: CONTRACT_VERSION, encounter: enc, seq: r.seq, record_digest: r.record_digest, recorded_at: r.recorded_at, ...ELIGIBILITY });
export function buildViews(chain, { salt, include = ['asr', 'radar', 'clinical', 'quality'], digest, serverVerified = false } = {}) {
  if (!salt || String(salt).length < 16) throw new Error('PSEUDONYM_SALT_REQUIRED');
  if (!digest && serverVerified !== true) throw new Error('CHAIN_NOT_VERIFIED: supply digest() or serverVerified=true');
  const v = verifyChain(chain, { digest }); if (!v.ok) throw new Error('CHAIN_NOT_VERIFIED: ' + v.error);
  const enc = 'enc_' + sha(salt + '|' + (chain[0]?.encounter_id ?? 'x')).slice(0, 16);
  const out = { contract: CONTRACT_VERSION, encounter: enc, asr: [], radar: [], clinical: [], quality: [], rejected: [] };
  for (const r of chain) {
    const p = r.payload || {};
    if (r.kind === 'transcript_provisional' || r.kind === 'transcript_final' || r.kind === 'transcript_corrected') {
      if (include.includes('asr')) out.asr.push({ ...base(r, enc), source_layer: r.kind === 'transcript_corrected' ? 'physician_correction' : 'original_source_machine_asr', stage: r.kind, text: p.text ?? null, text_digest: p.text_digest ?? null, provenance: p.source ?? 'unreported' });
    } else if (r.kind === 'clinical_fields' || r.kind === 'physician_edit') {
      if (include.includes('clinical')) out.clinical.push({ ...base(r, enc), source_layer: r.kind === 'physician_edit' ? (p.physician_review ? 'explicit_review' : 'physician_correction') : 'ai_generated', fields: p.fields ?? null, before_digest: p.before_digest ?? null, after_digest: p.after_digest ?? p.fields_digest ?? null });
    } else if (r.kind === 'radar') {
      if (p.schema !== 'nexa.radar.event.v2') { out.rejected.push({ seq: r.seq, reason: 'LEGACY_RADAR_PAYLOAD' }); continue; }
      const val = validateRadarEvent(p); if (!val.ok) { out.rejected.push({ seq: r.seq, reason: 'SCHEMA_INVALID', errors: val.errors.slice(0, 3) }); continue; }
      const layer = p.event === 'guided_entry' ? (p.origin === 'physician_manual' ? 'physician_response' : 'ai_generated_local_rule') : p.event === 'physician_response' || p.event === 'physician_response_undone' ? 'physician_response' : p.event === 'alert_status' ? 'physician_response' : p.event === 'session_close' ? 'explicit_review' : (p.generated_by === 'ai' ? 'ai_generated' : 'ai_generated_local_rule');
      if (include.includes('radar')) out.radar.push({ ...base(r, enc), source_layer: layer, event: p.event, event_payload: p.event === 'guided_entry' ? { ...p, ...minimizeGuidedValue({ tipo: p.kind, ref: p.ref, valor: p.value, extra: p.detail }) } : p });
      if (include.includes('quality')) {
        const q = qualitySignal(p); if (q) out.quality.push({ ...base(r, enc), source_layer: 'derived_signal', signal: q, note: 'signal only: not a quality label, not an adjudication' });
      }
    }
  }
  return out;
}
// Signals for CORE QUALITY. Ignored/removed is NEVER "incorrect"; AI output is never truth; a physician correction of an AI-origin answer is only a signal.
function qualitySignal(p) {
  if (p.event === 'physician_response' && p.is_correction) return { type: 'physician_corrected_earlier_response', answer_class: p.answer_class };
  if (p.event === 'physician_response_undone') return { type: 'physician_retracted_response' };
  if (p.event === 'suggestion_removed') return { type: 'suggestion_no_longer_shown', removal_reason: p.removal_reason, implies_incorrect: false };
  if (p.event === 'physician_response' && p.answer_class === 'does_not_know') return { type: 'physician_marked_does_not_know', implies_negative_finding: false };
  if (p.event === 'physician_response' && p.answer_class === 'not_applicable') return { type: 'physician_marked_not_applicable', implies_negative_finding: false };
  if (p.event === 'alert_status' && p.reason) return { type: 'alert_review_with_justification', status: p.status };
  return null;
}
