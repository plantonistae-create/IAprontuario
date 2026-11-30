// Authorization manifest for NON-synthetic input to the dataset CLI. Fail-closed STRUCTURAL validation.
// IMPORTANT: offline structural validation is NOT proof of authority (no signature/authority source exists in this offline build).
import { defineSchema, validate } from './engine.mjs';
import { PURPOSES, TASKS } from './rights-grant.mjs';
import { sha256 } from '../lib/util.mjs';

export const AuthorizedManifestSchema = defineSchema({
  name: 'authorized-manifest', version: 'nexa-core-authorized-manifest-v1',
  fields: {
    authorization_id: { type: 'string', pattern: /^[A-Za-z0-9._-]{6,64}$/ }, authorized_by: { type: 'string', minLength: 3, maxLength: 200 },
    authorized_at: { type: 'iso' }, expires_at: { type: 'iso' }, revoked_at: { type: 'iso', nullable: true },
    input_sha256: { type: 'sha256' }, record_count: { type: 'integer', min: 1 },
    purposes: { type: 'array', items: { type: 'enum', values: PURPOSES }, minItems: 1 }, tasks: { type: 'array', items: { type: 'enum', values: TASKS }, minItems: 1 },
    legal_basis_ref: { type: 'string', minLength: 3, maxLength: 300 },
    deidentification: { type: 'schema', schema: defineSchema({ nested: true, name: 'deid', version: 'nexa-core-deid-v1', fields: { verified: { type: 'boolean', equals: true }, verified_by: { type: 'string', minLength: 3, maxLength: 200 }, derivative_sha256: { type: 'sha256' } } }) },
  },
});

/** @returns {{ok:boolean, reasons:string[]}} reasons non-empty => REFUSE. */
export function validateAuthorizedManifest(manifest, { inputBytes, recordCount, purposes, task, now = new Date() }) {
  const r = validate(AuthorizedManifestSchema, manifest);
  if (!r.ok) return { ok: false, reasons: ['AUTH_MANIFEST_SCHEMA_INVALID', ...r.errors.map((e) => `AUTH_${e.code}:${e.path}`)] };
  const reasons = [];
  if (sha256(inputBytes) !== manifest.input_sha256) reasons.push('AUTH_INPUT_DIGEST_MISMATCH');
  if (manifest.deidentification.derivative_sha256 !== manifest.input_sha256) reasons.push('AUTH_DEID_DERIVATIVE_NOT_BOUND_TO_INPUT');
  if (manifest.record_count !== recordCount) reasons.push('AUTH_RECORD_COUNT_MISMATCH');
  if (Date.parse(manifest.authorized_at) > now) reasons.push('AUTH_NOT_YET_VALID');
  if (Date.parse(manifest.expires_at) <= now) reasons.push('AUTH_EXPIRED');
  if (manifest.revoked_at) reasons.push('AUTH_REVOKED');
  for (const p of purposes) if (!manifest.purposes.includes(p)) reasons.push(`AUTH_PURPOSE_NOT_COVERED:${p}`);
  if (!manifest.tasks.includes(task)) reasons.push(`AUTH_TASK_NOT_COVERED:${task}`);
  return { ok: reasons.length === 0, reasons };
}
