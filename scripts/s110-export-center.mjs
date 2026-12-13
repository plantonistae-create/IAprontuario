// NEXA S11.0 — export center (SYNTHETIC / offline). Turns verified Radar+transcript chains into a JSONL + manifest and verifies them again.
// Assistential preservation is NOT training authorization: purpose "training" is refused here unconditionally; "synthetic_evaluation" needs an explicit, unexpired, unrevoked grant.
// Every row stays training_eligible=false, label=null, adjudication=null (eligibility is decided by the Core eligibility planner + attested human review elsewhere).
// No hosted structure is created; nothing is written outside the chosen output directory.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { buildViews, payloadDigest, CONTRACT_VERSION } from './s103-core-view.mjs';
export const MANIFEST_SCHEMA = 'nexa.export.manifest.v1';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const VIEWS = ['asr', 'radar', 'clinical', 'quality'];
export function gatePurpose(purpose, grant, now = new Date()) {
  if (purpose === 'inspection') return { allowed: true, basis: 'assistential_inspection' };
  if (purpose === 'training') { const e = new Error('TRAINING_NOT_AUTHORIZED: training export is refused by this tool; eligibility needs an attested human review + rights per tuple (Core eligibility planner) and trainingAuthorized'); e.code = 'TRAINING_NOT_AUTHORIZED'; throw e; }
  if (purpose === 'synthetic_evaluation') {
    const ok = grant && grant.purpose === 'synthetic_evaluation' && grant.scope === 'synthetic' && grant.revoked === false && grant.granted_by && grant.expires_at && new Date(grant.expires_at) > now;
    if (!ok) { const e = new Error('GRANT_REQUIRED: synthetic_evaluation needs an explicit unexpired, unrevoked grant with scope "synthetic"'); e.code = 'GRANT_REQUIRED'; throw e; }
    return { allowed: true, basis: 'explicit_grant', granted_by_digest: sha(String(grant.granted_by)).slice(0, 16) };
  }
  const e = new Error('UNKNOWN_PURPOSE'); e.code = 'UNKNOWN_PURPOSE'; throw e;
}
/** chains: [{ chain:[M2-like records], owner_id, digest? , serverVerified? }]. owner_id is only used to derive an author pseudonym and is never written. */
export function exportEncounters(chains, { salt, purpose = 'inspection', grant = null, outDir, createdAt = null, provenance = {} } = {}) {
  const gate = gatePurpose(purpose, grant);
  if (!salt || String(salt).length < 16) throw new Error('PSEUDONYM_SALT_REQUIRED');
  if (!outDir) throw new Error('OUT_DIR_REQUIRED');
  const lines = [], counts = Object.fromEntries(VIEWS.map((v) => [v, 0])), encounters = []; let rejected = 0;
  for (const c of chains) {
    const views = buildViews(c.chain, { salt, digest: c.digest ?? payloadDigest, serverVerified: c.serverVerified === true });
    const author = 'doc_' + sha(salt + '|author|' + c.owner_id).slice(0, 16);
    for (const v of VIEWS) for (const row of views[v]) { lines.push(JSON.stringify({ view: v, author, ...row })); counts[v]++; }
    rejected += views.rejected.length; encounters.push({ encounter: views.encounter, author, records: c.chain.length, chain_verified: true });
  }
  const jsonl = lines.join('\n') + (lines.length ? '\n' : '');
  mkdirSync(outDir, { recursive: true }); writeFileSync(join(outDir, 'export.jsonl'), jsonl);
  const manifest = { schema: MANIFEST_SCHEMA, contract: CONTRACT_VERSION, purpose, purpose_gate: gate, created_at: createdAt, provenance, encounters, counts, rejected_records: rejected,
    files: [{ name: 'export.jsonl', bytes: Buffer.byteLength(jsonl), rows: lines.length, sha256: sha(jsonl) }], training_eligible_rows: 0, identifiers_exported: false };
  manifest.manifest_sha256 = sha(JSON.stringify({ ...manifest, manifest_sha256: undefined }));
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1));
  return manifest;
}
/** Re-verifies a written export: file hashes, row counts, manifest self-hash, eligibility invariants, and absence of raw identifiers. */
export function verifyExport(dir) {
  const why = [], mp = join(dir, 'manifest.json');
  if (!existsSync(mp)) return { ok: false, reasons: ['manifest.json missing'] };
  const m = JSON.parse(readFileSync(mp, 'utf8'));
  if (m.schema !== MANIFEST_SCHEMA) why.push('schema');
  if (sha(JSON.stringify({ ...m, manifest_sha256: undefined })) !== m.manifest_sha256) why.push('manifest self-hash mismatch (manifest altered)');
  for (const f of m.files || []) {
    const p = join(dir, f.name); if (!existsSync(p)) { why.push(`${f.name} missing`); continue; }
    const buf = readFileSync(p, 'utf8'); if (sha(buf) !== f.sha256) why.push(`${f.name} sha256 mismatch (file altered)`);
    const rows = buf.split('\n').filter(Boolean); if (rows.length !== f.rows) why.push(`${f.name} row count ${rows.length} != ${f.rows}`);
    for (const [i, line] of rows.entries()) { let r; try { r = JSON.parse(line); } catch { why.push(`row ${i + 1} not JSON`); continue; }
      if (r.training_eligible !== false || r.label !== null || r.adjudication !== null) why.push(`row ${i + 1} violates eligibility invariants`);
      if (/owner_id|user_id|email|"id":"[0-9a-f]{8}-[0-9a-f]{4}-/.test(line)) why.push(`row ${i + 1} contains a raw identifier`); }
  }
  if (m.training_eligible_rows !== 0) why.push('training_eligible_rows must be 0');
  return { ok: why.length === 0, reasons: why, manifest: m };
}
