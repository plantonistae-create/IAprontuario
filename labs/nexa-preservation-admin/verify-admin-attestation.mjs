// OFFLINE verifier for the administrative attestation. Reads one local JSON file; no network. Refuses placeholders and anything that looks like a secret.
import { readFileSync } from 'node:fs';
const SECRET = [/AKIA[0-9A-Z]{12,}/, /\b[0-9]{12}\b/, /BEGIN [A-Z ]*PRIVATE KEY/, /eyJ[A-Za-z0-9_-]{20,}/, /\b(password|senha|token|secret)\s*[:=]\s*\S+/i, /\b[A-Za-z0-9/+=]{40}\b/];
export function verify(doc) {
  const problems = [], text = JSON.stringify(doc);
  for (const re of SECRET) if (re.test(text)) problems.push('LOOKS_LIKE_A_SECRET_OR_ACCOUNT_ID:' + re.source.slice(0, 20));
  if (doc?.schema !== 'nexa-preservation-admin-attestation-v1') problems.push('BAD_SCHEMA');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doc?.prepared_on || '')) problems.push('BAD_DATE');
  const ok = (v) => typeof v === 'string' && /^(YES|SIM)\b/i.test(v.trim()) && v.trim().length > 3;
  const missing = [];
  for (const [k, v] of Object.entries(doc?.mandatory || {})) if (!ok(v)) missing.push(k);
  if (!doc?.mandatory || Object.keys(doc.mandatory).length < 14) problems.push('MANDATORY_SECTION_INCOMPLETE');
  const ready = problems.length === 0 && missing.length === 0;
  return { ready, problems, missing_mandatory: missing, optional_yes: Object.entries(doc?.optional || {}).filter(([, v]) => ok(v)).map(([k]) => k), verdict: ready ? 'ADMIN_PREREQUISITES_ATTESTED (still NOT an activation authorization)' : 'NOT_READY' };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const f = process.argv[2]; if (!f) { console.error('usage: node verify-admin-attestation.mjs <attestation.json>'); process.exit(2); }
  const r = verify(JSON.parse(readFileSync(f, 'utf8'))); console.log(JSON.stringify(r, null, 1)); process.exit(r.ready ? 0 : 1);
}
