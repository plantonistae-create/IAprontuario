// Rights gate: a record passes only with a valid, unexpired, unrevoked grant for its exact tuple AND the requested purpose.
// Training never implies evaluation and vice versa. Revocation is sticky (any revoked revision of the tuple denies). Fail-closed on ambiguity.
import { validateGrant, grantTuple } from '../schemas/rights-grant.mjs';
import { canonicalize } from '../lib/util.mjs';

/** @returns {{allowed:boolean, reasons:string[], grant_id?:string, revision?:number}} */
export function evaluateRights(record, { task, purpose }, grants, now = new Date()) {
  const tuple = [record.owner, record.encounter, task, purpose, record.modality, record.source_policy].join('|');
  const valid = [];
  for (const g of grants ?? []) if (validateGrant(g).ok && grantTuple(g) === tuple) valid.push(g);
  if (!valid.length) return { allowed: false, reasons: ['RIGHTS_NO_GRANT'] };
  if (valid.some((g) => g.revoked_at)) return { allowed: false, reasons: ['RIGHTS_REVOKED'] };
  const top = Math.max(...valid.map((g) => g.revision)), latest = valid.filter((g) => g.revision === top);
  if (new Set(latest.map(canonicalize)).size > 1) return { allowed: false, reasons: ['RIGHTS_AMBIGUOUS_REVISION'] };
  const g = latest[0], reasons = [];
  if (Date.parse(g.issued_at) > now) reasons.push('RIGHTS_NOT_YET_VALID');
  if (Date.parse(g.expires_at) <= now) reasons.push('RIGHTS_EXPIRED');
  return { allowed: reasons.length === 0, reasons, grant_id: g.grant_id, revision: g.revision };
}

/** Auto-issue grants for records that are flagged synthetic (CLI synthetic mode only). Refuses non-synthetic records. */
export function issueSyntheticGrants(records, { task, purposes, now = new Date(), ttlDays = 30 }) {
  const out = [];
  for (const r of records) {
    if (r.synthetic !== true || r.source_policy !== 'synthetic') continue;
    for (const purpose of purposes) {
      out.push({ schema_version: 'nexa-core-rights-grant-v1', grant_id: `syn-${r.record_id}-${purpose}`.slice(0, 64), owner: r.owner, encounter: r.encounter, task, purpose, modality: r.modality, source_policy: 'synthetic', revision: 1,
        issued_at: new Date(now.getTime() - 86400000).toISOString(), expires_at: new Date(now.getTime() + ttlDays * 86400000).toISOString(), revoked_at: null, authorized_by: 'synthetic-auto-grant', basis: 'synthetic record: no patient involved' });
    }
  }
  return out;
}
