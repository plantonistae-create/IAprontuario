// ASSISTENTIAL export: a human-readable, owner-scoped package of recovered audio for care continuity (the physician / patient-care purpose), with a verifiable manifest.
// It is NOT a dataset, NOT a capture record and carries NO training / evaluation / secondary-use right. This module cannot mint a core rights grant and never imports core/.
// Any later use for training or evaluation requires a SEPARATE grant evaluated by the core rights gate (owner|encounter|task|purpose|modality|source_policy tuple).
import { PresError, sha256, hmacHex, canonical, iso, assertId } from '../util.mjs';
import { PURPOSE, NO_RIGHTS } from '../manifest.mjs';

export const EXPORT_SCHEMA = 'nexa-pres-export-v1', EXPORT_PURPOSE = 'assistential_export', ALLOWED_PURPOSES = Object.freeze(['assistential_care']);
const issued = new WeakSet();

/** Creates the export authorization: owner-scoped, time-boxed, two different principals (requester and approver). The ONLY accepted purpose is assistential care. */
export function authorizeAssistentialExport({ owner, requester, approver, purpose = 'assistential_care', reason, issuedAtMs, ttlMs = 24 * 3_600_000 }) {
  assertId('owner', owner); if (!ALLOWED_PURPOSES.includes(purpose)) throw new PresError('EXPORT_PURPOSE_NOT_ALLOWED', `only ${ALLOWED_PURPOSES.join(',')} may be authorised here; training/evaluation need a separate grant outside preservation`);
  if (!requester || !approver || requester === approver) throw new PresError('EXPORT_TWO_PERSON_REQUIRED');
  if (typeof reason !== 'string' || reason.length < 5) throw new PresError('EXPORT_REASON_REQUIRED');
  if (!Number.isFinite(issuedAtMs) || ttlMs <= 0 || ttlMs > 7 * 86_400_000) throw new PresError('EXPORT_BAD_WINDOW');
  const a = Object.freeze({ kind: 'assistential-export-authorization', owner, requester, approver, purpose, reason, issued_at: issuedAtMs, expires_at: issuedAtMs + ttlMs }); issued.add(a); return a;
}

/**
 * @param {{authorization:object, recovered:{report:object,data:Map<number,Buffer>,ctx:object|null}, clock:{now:()=>number}, auditSalt:string, audit?:object, allowPartial?:boolean}} o
 * @returns {{files:Map<string,Buffer>, manifest:object}}
 */
export function buildAssistentialExport({ authorization, recovered, clock, auditSalt, audit = null, allowPartial = false }) {
  const refuse = (code) => { audit?.append({ actor: authorization?.requester ?? 'unknown', action: 'export_refused', outcome: 'refused', meta: { reason_code: code.toLowerCase() } }); throw new PresError(code); };
  if (!authorization || !issued.has(authorization)) refuse('EXPORT_NOT_AUTHORIZED');
  if (clock.now() >= authorization.expires_at || clock.now() < authorization.issued_at) refuse('EXPORT_AUTHORIZATION_EXPIRED');
  const { report, data, ctx } = recovered; if (!ctx || !report) refuse('EXPORT_NO_KEY_OR_CONTEXT');
  if (ctx.owner !== authorization.owner) refuse('EXPORT_OWNER_MISMATCH');
  if (!report.complete && !allowPartial) refuse('EXPORT_SOURCE_INCOMPLETE');
  const seqs = [...data.keys()].sort((a, b) => a - b), files = new Map(), listing = [];
  for (const seq of seqs) { const name = `audio/chunk-${String(seq).padStart(6, '0')}.bin`, b = Buffer.from(data.get(seq)); files.set(name, b); listing.push({ name, size: b.length, sha256: sha256(b) }); }
  const packageId = hmacHex(auditSalt, 'export', authorization.owner, ctx.encounter, ctx.session).slice(0, 24);
  const manifest = {
    schema_version: EXPORT_SCHEMA, purpose: EXPORT_PURPOSE, preservation_purpose: PURPOSE, rights: { ...NO_RIGHTS }, grants: [], package_id: packageId,
    owner: ctx.owner, encounter: ctx.encounter, session: ctx.session, complete: !!report.complete, chunk_count: seqs.length, missing: report.missing ?? [], created_at: iso(clock.now()), files: listing,
    authorization: { purpose: authorization.purpose, requester_h: hmacHex(auditSalt, 'actor', authorization.requester).slice(0, 16), approver_h: hmacHex(auditSalt, 'actor', authorization.approver).slice(0, 16), expires_at: iso(authorization.expires_at) },
    restrictions: ['assistential_use_only', 'no_model_training', 'no_evaluation_or_benchmarking', 'no_secondary_use', 'no_transfer_without_new_authorization'],
  };
  manifest.manifest_digest = sha256(canonical({ ...manifest, manifest_digest: undefined }));
  const readme = [
    'NEXA - PACOTE ASSISTENCIAL / ASSISTENTIAL PACKAGE', '', `Pacote / package: ${packageId}`, `Gerado em / created: ${manifest.created_at}`, `Completo / complete: ${manifest.complete ? 'sim / yes' : 'NAO / NO (ver missing em MANIFEST.json)'}`, `Trechos de audio / audio chunks: ${seqs.length}`, '',
    'FINALIDADE: continuidade do cuidado ao paciente, para o titular e seu medico. / PURPOSE: continuity of patient care for the data owner and their physician.',
    'ESTE PACOTE NAO AUTORIZA treinamento, avaliacao, benchmark ou qualquer uso secundario de modelos de IA. Isso exige uma autorizacao SEPARADA e especifica.',
    'THIS PACKAGE DOES NOT AUTHORISE training, evaluation, benchmarking or any secondary / AI-model use. That requires a SEPARATE, specific grant.', '',
    'COMO VERIFICAR / HOW TO VERIFY: recompute SHA-256 of each file under audio/ and compare with MANIFEST.json; the manifest_digest covers the manifest itself.',
    'LIMITES / LIMITS: audio chunks are raw recovered segments in recording order; this package contains no transcript, diagnosis or clinical conclusion. Not legal advice.', '',
  ].join('\n');
  files.set('LEIAME.txt', Buffer.from(readme)); files.set('MANIFEST.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  audit?.append({ actor: authorization.requester, action: 'export_made', target: packageId, meta: { count: seqs.length } });
  return { files, manifest };
}

/** Independent verification of a package (no keys needed). */
export function verifyExportPackage(files) {
  const mf = files.get('MANIFEST.json'); if (!mf) return { ok: false, code: 'NO_MANIFEST' };
  let m; try { m = JSON.parse(mf.toString()); } catch { return { ok: false, code: 'MANIFEST_UNPARSEABLE' }; }
  if (m.schema_version !== EXPORT_SCHEMA || m.purpose !== EXPORT_PURPOSE) return { ok: false, code: 'WRONG_SCHEMA' };
  if (canonical(m.rights) !== canonical(NO_RIGHTS) || (m.grants ?? []).length) return { ok: false, code: 'RIGHTS_ESCALATION' };
  if (sha256(canonical({ ...m, manifest_digest: undefined })) !== m.manifest_digest) return { ok: false, code: 'MANIFEST_TAMPERED' };
  for (const f of m.files) { const b = files.get(f.name); if (!b) return { ok: false, code: 'FILE_MISSING', name: f.name }; if (sha256(b) !== f.sha256) return { ok: false, code: 'FILE_TAMPERED', name: f.name }; }
  for (const name of files.keys()) if (name.startsWith('audio/') && !m.files.some((f) => f.name === name)) return { ok: false, code: 'UNLISTED_FILE', name };
  return { ok: true, chunks: m.files.length };
}
