import { defineSchema, validate } from './engine.mjs';
import consulta from '../../nexa-modo-consulta.js';

export const ASSESSMENT_RECORD_VERSION = 'nexa-core-assessment-record-v1';
export const ASSESSMENT_ORIGINS = ['complaint_symptoms', 'speech_recognized', 'physician_manual'];
const catalogs = {
  complaint_symptoms: consulta.SINT,
  speech_recognized: consulta.DIAG,
  physician_manual: [...consulta.SINT, ...consulta.DIAG],
};
const ItemSchema = defineSchema({
  nested: true, name: 'assessment-item', version: 'nexa-core-assessment-item-v1',
  fields: {
    nome: { type: 'string', minLength: 1, maxLength: 160 },
    cid: { type: 'string', pattern: /^[A-Z][0-9]{2}(\.[0-9A-Z]{1,4})?$/, nullable: true },
    interrogado: { type: 'boolean' },
  },
});
const EntrySchema = defineSchema({
  nested: true, name: 'assessment-entry', version: 'nexa-core-assessment-entry-v1',
  fields: {
    seq: { type: 'integer', min: 1 }, at: { type: 'iso' },
    origem: { type: 'enum', values: ASSESSMENT_ORIGINS },
    itens: { type: 'array', items: { type: 'schema', schema: ItemSchema }, maxItems: 100 },
    confirmado: { type: 'boolean' },
    fala_atribuida_ao_medico: { type: 'boolean', nullable: true },
    versao_reconhecedor: { type: 'enum', values: ['modo-consulta/1.1'], nullable: true },
    revisa: { type: 'integer', min: 1, nullable: true },
  },
  refine(o, err) {
    const automatic = o.origem !== 'physician_manual';
    if (automatic && o.confirmado) err('confirmado', 'AUTO_NOT_VALIDATED');
    if (automatic !== (o.versao_reconhecedor !== null)) err('versao_reconhecedor', 'RECOGNIZER_PROVENANCE');
    if (o.origem !== 'speech_recognized' && o.fala_atribuida_ao_medico !== null) err('fala_atribuida_ao_medico', 'SPEAKER_NOT_APPLICABLE');
    if (automatic && !o.itens.length) err('itens', 'ITEMS_REQUIRED');
    if (Object.keys(o.itens).length !== o.itens.length) err('itens', 'ARRAY_NOT_DENSE');
    o.itens.forEach((item, i) => {
      if (!catalogs[o.origem].some(x => x.nome === item.nome && ((x.cid || null) === item.cid || (!automatic && item.cid === null)))) err(`itens[${i}]`, 'UNSTRUCTURED_ITEM');
      if (o.origem === 'complaint_symptoms' && item.interrogado) err(`itens[${i}].interrogado`, 'SYMPTOM_NOT_HYPOTHESIS');
    });
  },
});
const EligibilitySchema = defineSchema({
  nested: true, name: 'assessment-eligibility', version: 'nexa-core-assessment-eligibility-v1',
  fields: {
    evaluation: { type: 'boolean', equals: false }, training: { type: 'boolean', equals: false },
    evaluation_grant_id: { type: 'string', nullable: true }, training_grant_id: { type: 'string', nullable: true },
  },
  refine(o, err) {
    if (o.evaluation_grant_id !== null || o.training_grant_id !== null) err('evaluation_grant_id', 'GRANT_WITHOUT_ELIGIBILITY');
  },
});
export const AssessmentRecordSchema = defineSchema({
  name: 'assessment-record', version: ASSESSMENT_RECORD_VERSION,
  fields: {
    pseudonym: { type: 'string', pattern: /^p-[0-9a-f]{32}$/ },
    history: { type: 'array', items: { type: 'schema', schema: EntrySchema }, maxItems: 1000 },
    eligibility: { type: 'schema', schema: EligibilitySchema },
  },
  refine(o, err) {
    if (Object.keys(o.history).length !== o.history.length) err('history', 'ARRAY_NOT_DENSE');
    o.history.forEach((entry, i) => {
      if (entry.seq !== i + 1) err(`history[${i}].seq`, 'SEQ_GAP');
      if (entry.revisa !== (i || null)) err(`history[${i}].revisa`, 'REVISION_BROKEN');
      if (i && Date.parse(entry.at) < Date.parse(o.history[i - 1].at)) err(`history[${i}].at`, 'TIME_ORDER');
    });
  },
});
export const validateAssessmentRecord = o => validate(AssessmentRecordSchema, o);
