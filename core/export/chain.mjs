// Faithful re-implementation (not a copy of the file) of the V5.23 capture-chain verification, used by the S6.2 signed-envelope path.
// Rules mirrored from experimental/nexa-core-capture-eligibility.V523.mjs: genesis zeros, seq 1..n, parent link, payload_canonical (PostgreSQL payload::text) is authoritative,
// payload_digest = sha256(payload_canonical), record_digest = sha256(owner|encounter|seq|kind|payload_digest|parent_digest), UUID scope, server attestation matches head/count/scope.
// tests/core/export.test.mjs cross-checks this module against the V5.23 planner on valid and tampered chains. SYNTHETIC lab code; no I/O.
import { isDeepStrictEqual } from 'node:util';
import { sha256 } from '../lib/util.mjs';

export const CHAIN_KINDS = ['audio_ref', 'transcript_provisional', 'transcript_final', 'transcript_corrected', 'clinical_fields', 'radar', 'physician_edit', 'provenance'];
export const GENESIS = '0'.repeat(64);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** @returns {{ok:boolean, reasons:string[], head:string|null, count:number}} */
export function verifyChain(chain, attestation, ownerId, encounterId) {
  if (!Array.isArray(chain) || !chain.length) return { ok: false, reasons: ['CHAIN_EMPTY'], head: null, count: 0 };
  if (typeof ownerId !== 'string' || !UUID.test(ownerId) || typeof encounterId !== 'string' || !UUID.test(encounterId)) return { ok: false, reasons: ['CHAIN_SCOPE_INVALID'], head: null, count: chain.length };
  const owner = ownerId.toLowerCase(), encounter = encounterId.toLowerCase(), reasons = [];
  if (!attestation || attestation.valid !== true || attestation.records !== chain.length || attestation.head !== chain.at(-1)?.record_digest) reasons.push('CHAIN_NOT_SERVER_ATTESTED');
  if (attestation && (attestation.owner_id !== owner || attestation.encounter_id !== encounter)) reasons.push('CHAIN_ATTESTATION_SCOPE_MISMATCH');
  let parent = GENESIS;
  for (const [i, row] of chain.entries()) {
    if (!row || row.seq !== i + 1) reasons.push('CHAIN_SEQUENCE_GAP');
    if (!row || !CHAIN_KINDS.includes(row.kind)) reasons.push('CHAIN_UNKNOWN_KIND');
    if (!row) continue;
    if (row.parent_digest !== parent) reasons.push('CHAIN_PARENT_MISMATCH');
    parent = row.record_digest;
    if (typeof row.payload_canonical !== 'string') { reasons.push('CHAIN_CANONICAL_PAYLOAD_REQUIRED'); continue; }
    let payload; try { payload = JSON.parse(row.payload_canonical); } catch { reasons.push('CHAIN_CANONICAL_PAYLOAD_INVALID'); continue; }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !isDeepStrictEqual(payload, row.payload)) reasons.push('CHAIN_PAYLOAD_MISMATCH');
    const pd = sha256(row.payload_canonical);
    if (row.payload_digest !== pd) reasons.push('CHAIN_PAYLOAD_DIGEST_MISMATCH');
    if (row.record_digest !== sha256([owner, encounter, row.seq, row.kind, pd, row.parent_digest].join('|'))) reasons.push('CHAIN_RECORD_DIGEST_MISMATCH');
  }
  const uniq = [...new Set(reasons)];
  return { ok: uniq.length === 0, reasons: uniq, head: chain.at(-1)?.record_digest ?? null, count: chain.length };
}

/** Digest over the ordered tuples of the verified chain + scope (same shape as the S6.3 lab snapshot digest, new domain prefix). */
export function snapshotDigest(chain, ownerId, encounterId) {
  const tuples = chain.map((r) => [r.seq, r.kind, r.payload_canonical, r.payload_digest, r.parent_digest, r.record_digest]);
  return sha256(Buffer.from(JSON.stringify(['nexa-core-s62-snapshot-v1', ownerId.toLowerCase(), encounterId.toLowerCase(), chain.at(-1)?.record_digest ?? null, chain.length, tuples]), 'utf8'));
}
