import { defineSchema, validate, ID, NONEMPTY } from './engine.mjs';
import { ProvenanceSchema } from './provenance.mjs';

export const SPEAKERS = ['medico', 'paciente', 'acompanhante', 'enfermeiro', 'desconhecido'];
export const MODALITIES = ['text', 'transcript'];
export const SOURCE_POLICIES = ['synthetic', 'physician_authorized', 'licensed'];
export const LABEL_STATUSES = ['synthetic_ground_truth', 'physician_corrected', 'machine_generated', 'human_core_reviewed'];
const S = { type: 'string', minLength: 1, maxLength: 300 }, SN = { ...S, nullable: true };

export const TurnSchema = defineSchema({ nested: true, name: 'turn', version: 'nexa-core-turn-v1', fields: { speaker: { type: 'enum', values: SPEAKERS }, text: NONEMPTY } });
export const MedLabelSchema = defineSchema({ nested: true, name: 'med-label', version: 'nexa-core-med-label-v1', fields: { nome: S, dose: SN, unidade: SN, frequencia: SN } });
export const AllergyLabelSchema = defineSchema({ nested: true, name: 'allergy-label', version: 'nexa-core-allergy-label-v1', fields: { substancia: S, status: { type: 'enum', values: ['presente', 'negada'] } } });
export const LabelsSchema = defineSchema({
  nested: true, name: 'labels', version: 'nexa-core-labels-v1',
  fields: {
    queixa_principal: { ...S, required: false }, hda: { ...S, required: false },
    antecedentes: { type: 'array', items: S, required: false }, medicacoes: { type: 'array', items: { type: 'schema', schema: MedLabelSchema }, required: false },
    nao_usa: { type: 'array', items: S, required: false }, prescricao: { type: 'array', items: { type: 'schema', schema: MedLabelSchema }, required: false },
    alergias: { type: 'array', items: { type: 'schema', schema: AllergyLabelSchema }, required: false },
    exame_fisico: { type: 'array', items: S, required: false }, exames_solicitados: { type: 'array', items: S, required: false },
  },
});

/** Capture record envelope. owner/encounter/group_id are PROTECTED identifiers (never exported raw). */
export const CaptureRecordSchema = defineSchema({
  name: 'capture-record', version: 'nexa-core-capture-record-v1',
  fields: {
    record_id: ID, owner: ID, encounter: ID, group_id: ID,
    synthetic: { type: 'boolean' }, modality: { type: 'enum', values: MODALITIES }, source_policy: { type: 'enum', values: SOURCE_POLICIES },
    language: { type: 'enum', values: ['pt-BR'] },
    text: NONEMPTY, turns: { type: 'array', items: { type: 'schema', schema: TurnSchema }, required: false, maxItems: 500 },
    labels: { type: 'schema', schema: LabelsSchema, required: false }, label_status: { type: 'enum', values: LABEL_STATUSES },
    provenance: { type: 'schema', schema: ProvenanceSchema }, created_at: { type: 'iso' },
  },
  refine(o, err) {
    if (o.synthetic === true && o.source_policy !== 'synthetic') err('source_policy', 'SYNTHETIC_POLICY_MISMATCH');
    if (o.synthetic === false && o.source_policy === 'synthetic') err('source_policy', 'SYNTHETIC_POLICY_MISMATCH');
  },
});
export const validateCaptureRecord = (o) => validate(CaptureRecordSchema, o);
