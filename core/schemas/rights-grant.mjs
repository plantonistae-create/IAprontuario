import { defineSchema, validate, ID } from './engine.mjs';
import { MODALITIES, SOURCE_POLICIES } from './capture-record.mjs';

export const TASKS = ['asr', 'diarization', 'structuring', 'hda', 'antecedentes', 'medicacoes', 'alergias', 'exame_fisico', 'radar', 'documentacao', 'quality_evaluation'];
export const PURPOSES = ['evaluation', 'training'];

/** Rights/consent grant. The tuple owner|encounter|task|purpose|modality|source_policy is what a record must match exactly; training never implies evaluation (and vice versa). */
export const RightsGrantSchema = defineSchema({
  name: 'rights-grant', version: 'nexa-core-rights-grant-v1',
  fields: {
    grant_id: ID, owner: ID, encounter: ID, task: { type: 'enum', values: TASKS }, purpose: { type: 'enum', values: PURPOSES },
    modality: { type: 'enum', values: MODALITIES }, source_policy: { type: 'enum', values: SOURCE_POLICIES },
    revision: { type: 'integer', min: 1 }, issued_at: { type: 'iso' }, expires_at: { type: 'iso' }, revoked_at: { type: 'iso', nullable: true },
    authorized_by: { type: 'string', minLength: 3, maxLength: 200 }, basis: { type: 'string', minLength: 3, maxLength: 500 },
  },
  refine(o, err) { if (Date.parse(o.expires_at) <= Date.parse(o.issued_at)) err('expires_at', 'EXPIRY_BEFORE_ISSUE'); },
});
export const validateGrant = (o) => validate(RightsGrantSchema, o);
export const grantTuple = (g) => [g.owner, g.encounter, g.task, g.purpose, g.modality, g.source_policy].join('|');
