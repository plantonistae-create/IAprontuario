// Export authorization = signed envelope (S6.2) + V5.23 chain verification + rights gate re-check at the decision point (docs S6.2 items 4 and 7).
// Fail-closed: any failed step refuses. The envelope proves chain integrity and issuer authority; it NEVER grants rights. Rights come only from the independent
// grants source (default deny). `grants` may be an array or a function returning the CURRENT grants, which is re-read immediately before release so a grant
// revoked after the envelope was issued (or between check and release) blocks the export.
import { verifyEnvelope } from './envelope.mjs';
import { evaluateRights } from '../dataset/rights-gate.mjs';
import { TASKS, PURPOSES } from '../schemas/rights-grant.mjs';
import { MODALITIES, SOURCE_POLICIES } from '../schemas/capture-record.mjs';

const current = (g) => (typeof g === 'function' ? g() : g);
/**
 * @returns {{authorized:boolean, reasons:string[], grant_id?:string, claims?:object}}
 */
export function authorizeExport({ envelope, snapshot, trust, nonces, expected, grants, task, purpose, modality = 'transcript', source_policy = 'synthetic', now = Date.now() }) {
  if (!TASKS.includes(task) || !PURPOSES.includes(purpose) || !MODALITIES.includes(modality) || !SOURCE_POLICIES.includes(source_policy)) return { authorized: false, reasons: ['AUTH_REQUEST_INVALID'] };
  // 1. cryptographic + chain verification WITHOUT consuming the nonce (a refused export must not burn a valid envelope)
  const env = verifyEnvelope(envelope, { trust, nonces, expected, snapshot, now, consume: false });
  if (!env.ok) return { authorized: false, reasons: env.reasons };
  const tuple = { owner: env.claims.owner_id, encounter: env.claims.encounter_id, modality, source_policy };
  // 2. rights (independent source, default deny)
  const r1 = evaluateRights(tuple, { task, purpose }, current(grants), new Date(now));
  if (!r1.allowed) return { authorized: false, reasons: r1.reasons, claims: env.claims };
  // 3. single-use nonce, consumed only for an otherwise allowed export
  if (!nonces.consume(env.claims.nonce, Date.parse(env.claims.expires_at), now)) return { authorized: false, reasons: ['ENV_REPLAY'], claims: env.claims };
  // 4. final re-check immediately before release against the live grants source
  const r2 = evaluateRights(tuple, { task, purpose }, current(grants), new Date(now));
  return r2.allowed ? { authorized: true, reasons: [], grant_id: r2.grant_id, claims: env.claims } : { authorized: false, reasons: r2.reasons, claims: env.claims };
}
