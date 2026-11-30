// Share ceremony helpers: k-of-n risk table, tamper-evident share envelopes (digital part), and a recovery DRILL that proves the owner key is reconstructible
// without ever returning or logging the secret. Physical custody (sealed paper, safes, who) is a HUMAN process described in docs/NEXA_S80_PRESERVATION_ADAPTERS.md.
import { randomBytes } from 'node:crypto';
import { PresError, sha256, canonical } from '../util.mjs';
import { decodeVssShare, verifyShare, commitmentsDigest } from '../shamir-vss.mjs';
import { ownerRecipientFromVss } from './service.mjs';

const choose = (n, r) => { let c = 1; for (let i = 1; i <= r; i++) c = (c * (n - r + i)) / i; return Math.round(c); };
/** P(at least k of n succeed) when each holder independently succeeds with probability p. */
export const probAtLeast = (n, k, p) => { let t = 0; for (let i = k; i <= n; i++) t += choose(n, i) * p ** i * (1 - p) ** (n - i); return t; };
/**
 * Table for every 2<=k<=n over n in {3,5,7}.  collusion_min = k (colluders needed to reconstruct); loss_tolerance = n-k (holders that may be lost for good);
 * availability = P(>=k reachable) with per-holder reachability pAvail; compromise = P(>=k independently compromised) with per-holder compromise probability pComp.
 * INDEPENDENCE IS AN ASSUMPTION: relatives, shared office, one cloud account or one phishing campaign correlate holders and make real numbers worse.
 */
export function thresholdTable({ pAvail = 0.9, pComp = 0.05, holders = [3, 5, 7] } = {}) {
  const rows = [];
  for (const n of holders) for (let k = 2; k <= n; k++) rows.push({ n, k, collusion_min: k, loss_tolerance: n - k, availability: probAtLeast(n, k, pAvail), compromise: probAtLeast(n, k, pComp), loss_and_compromise_safe: k <= n - 1 && k >= 2 });
  return rows;
}

/** Printable/storable envelope: the share plus integrity metadata. `seal` is a checksum over all fields (detects typos/edits); the Feldman check against PUBLIC commitments detects substitution. */
export function makeShareEnvelope({ shareString, holder, serial, commitments, ceremony }) {
  const d = decodeVssShare(shareString), body = { v: 1, ceremony, serial, holder, k: d.k, x: d.x, gen: d.gen, commitments_digest: commitmentsDigest(commitments), share: shareString };
  return { ...body, seal: sha256(canonical(body)).slice(0, 16) };
}
export function verifyShareEnvelope(env, commitments) {
  const { seal, ...body } = env;
  if (sha256(canonical(body)).slice(0, 16) !== seal) return { ok: false, code: 'ENVELOPE_TAMPERED' };
  if (body.commitments_digest !== commitmentsDigest(commitments)) return { ok: false, code: 'STALE_OR_FOREIGN_GENERATION' };
  let d; try { d = decodeVssShare(body.share); } catch { return { ok: false, code: 'SHARE_MALFORMED' }; }
  if (d.x !== body.x || d.gen !== body.gen) return { ok: false, code: 'ENVELOPE_INCONSISTENT' };
  return verifyShare(d, commitments) ? { ok: true } : { ok: false, code: 'SHARE_INVALID' };
}

/**
 * Recovery drill: verifies each presented envelope, then proves the quorum can open a freshly wrapped random test DEK. Never returns key material.
 * Meant to be run by the holders at a scheduled drill, offline, and its report archived (hash-chained audit entry is the caller's job).
 */
export function runRecoveryDrill({ envelopes, commitments, ownerPublic, handle = 'drill-handle', k }) {
  const report = { presented: envelopes.length, valid: [], invalid: [], quorum_ok: false, roundtrip_ok: false, missing_for_quorum: 0 };
  for (const e of envelopes) { const v = verifyShareEnvelope(e, commitments); (v.ok ? report.valid : report.invalid).push(v.ok ? e.holder : { holder: e.holder, code: v.code }); }
  const good = envelopes.filter((e) => report.valid.includes(e.holder)); report.missing_for_quorum = Math.max(0, k - good.length);
  if (good.length < k) return report;
  report.quorum_ok = true;
  const dek = randomBytes(32), entry = ownerPublic.wrap(dek, handle);
  try { const r = ownerRecipientFromVss(ownerPublic.id, good.map((e) => e.share), commitments); report.roundtrip_ok = r.unwrap(entry, handle).equals(dek); } catch (e) { report.roundtrip_ok = false; report.error = e.code ?? 'ERROR'; }
  dek.fill(0); return report;
}
export { PresError };
