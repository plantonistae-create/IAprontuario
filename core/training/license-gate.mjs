// License gate: refuses any training config whose model is not in the HUMAN-REVIEWED registry with commercial-use, fine-tuning AND redistribution all true.
// Fail-closed: unknown model, malformed registry/config, string "true", missing reviewer, UNVERIFIED license id => refused.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateTrainingConfig, validateRegistry } from './config.mjs';

export const DEFAULT_REGISTRY_PATH = join(dirname(fileURLToPath(import.meta.url)), 'model-registry.json');
export const loadRegistry = (path = DEFAULT_REGISTRY_PATH) => JSON.parse(readFileSync(path, 'utf8'));

/** @returns {{ok:boolean, reasons:string[], model?:object}} */
export function checkLicense(config, registry) {
  const reasons = [], cv = validateTrainingConfig(config), rv = validateRegistry(registry);
  if (!cv.ok) reasons.push(...cv.errors.map((e) => `CONFIG_${e.code}:${e.path}`));
  if (!rv.ok) reasons.push(...rv.errors.map((e) => `REGISTRY_${e.code}:${e.path}`));
  if (reasons.length) return { ok: false, reasons };
  const m = registry.models.find((x) => x.id === config.model.id);
  if (!m) return { ok: false, reasons: ['MODEL_NOT_IN_REGISTRY'] };
  if (m.license_reviewed !== true) reasons.push('LICENSE_NOT_REVIEWED');
  if (m.commercial_use !== true) reasons.push('COMMERCIAL_USE_NOT_APPROVED');
  if (m.fine_tuning_allowed !== true) reasons.push('FINE_TUNING_NOT_APPROVED');
  if (m.redistribution_allowed !== true) reasons.push('REDISTRIBUTION_NOT_APPROVED');
  if (!m.reviewed_by || !m.reviewed_at) reasons.push('NO_NAMED_HUMAN_REVIEWER');
  if (!m.license_evidence_ref) reasons.push('NO_LICENSE_EVIDENCE_REF');
  if (/^unverified$/i.test(m.license_id)) reasons.push('LICENSE_ID_UNVERIFIED');
  return { ok: reasons.length === 0, reasons, model: m };
}
export function assertLicenseOk(config, registry) {
  const r = checkLicense(config, registry);
  if (!r.ok) throw Object.assign(new Error(`LICENSE_GATE_REFUSED: ${r.reasons.join(',')}`), { code: 'LICENSE_GATE_REFUSED', reasons: r.reasons });
  return r.model;
}
