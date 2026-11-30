import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseJsonl } from '../../core/lib/util.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CORE = join(root, 'core');
export const loadFixtures = () => parseJsonl(readFileSync(join(CORE, 'fixtures', 'synthetic-consultations.jsonl'), 'utf8'));
export const SALT = 'unit-test-salt-0123456789', SEED = 'unit-seed-1', NOW = new Date('2026-06-01T00:00:00Z');
export const rec = (o = {}) => ({
  schema_version: 'nexa-core-capture-record-v1', record_id: 'rec-0001', owner: 'own-a', encounter: 'enc-a', group_id: 'grp-a', synthetic: true, modality: 'text', source_policy: 'synthetic', language: 'pt-BR',
  text: 'Estou com tosse há 3 dias. Tomo losartana 50 mg uma vez ao dia.', label_status: 'synthetic_ground_truth',
  provenance: { provider: 'p', model: 'm', model_version: '1', pipeline_version: 'v1' }, created_at: '2026-01-01T00:00:00Z', ...o,
});
export const grant = (r, o = {}) => ({
  schema_version: 'nexa-core-rights-grant-v1', grant_id: `g-${r.record_id}`, owner: r.owner, encounter: r.encounter, task: 'structuring', purpose: 'training', modality: r.modality, source_policy: r.source_policy,
  revision: 1, issued_at: '2026-01-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z', revoked_at: null, authorized_by: 'Comite Sintetico', basis: 'synthetic test', ...o,
});
