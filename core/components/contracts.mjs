// Component interfaces: input/output schemas for each replaceable Core component. Adapters (fake, rule-based, API, future Core models) must satisfy these.
// Adapter shape: { id, component, kind, provider, model, model_version, pipeline_version, description, run(input, ctx) -> output | Promise<output> }
// Adapters return ONLY the output; provenance is stamped by the router (an adapter cannot forge or omit it).
import { defineSchema, validate, assertValid } from '../schemas/engine.mjs';
import { TurnSchema } from '../schemas/capture-record.mjs';
import { CoreError } from '../lib/util.mjs';

export const COMPONENT_IDS = ['transcription', 'diarization', 'consultation_structuring', 'hda', 'antecedentes', 'medicacoes', 'alergias', 'exame_fisico', 'radar_clinico', 'documentacao', 'quality_evaluation'];
export const ADAPTER_KINDS = ['fake', 'rule_based_baseline', 'deterministic_metric', 'api_chatgpt', 'core_model'];

const S = (o = {}) => ({ type: 'string', maxLength: 20000, ...o }), SN = S({ nullable: true }), SUP = S({ minLength: 1 });
const sch = (name, fields) => ({ type: 'schema', schema: defineSchema({ nested: true, name, version: `nexa-core-${name}-v1`, fields }) });
const arr = (items, o = {}) => ({ type: 'array', items, maxItems: 200, ...o });
const TURNS = arr({ type: 'schema', schema: TurnSchema }, { minItems: 1 });
const def = (name, fields) => defineSchema({ nested: true, name, version: `nexa-core-${name}-v1`, fields });
const SECTIONS = sch('sections', { queixa_principal: S(), hda: S(), antecedentes: S(), medicacoes: S(), alergias: S(), exame_fisico: S(), conduta: S() });

export const COMPONENTS = {
  transcription: { input: def('asr-in', { audio_ref: S({ minLength: 1, maxLength: 200 }), language: { type: 'enum', values: ['pt-BR'] }, synthetic_reference_text: S({ required: false, minLength: 1 }), profile: { type: 'enum', values: ['perfect', 'noisy_noncritical', 'noisy_critical'], required: false } }),
    output: def('asr-out', { text: S(), segments: arr(sch('segment', { start_ms: { type: 'integer', min: 0 }, end_ms: { type: 'integer', min: 0 }, text: S() })) }) },
  diarization: { input: def('diar-in', { text: S({ minLength: 1 }) }), output: def('diar-out', { turns: arr({ type: 'schema', schema: TurnSchema }) }) },
  consultation_structuring: { input: def('struct-in', { turns: TURNS }), output: def('struct-out', { sections: SECTIONS }) },
  hda: { input: def('hda-in', { turns: TURNS }), output: def('hda-out', { hda: S(), queixa_principal: S(), support: arr(SUP) }) },
  antecedentes: { input: def('ant-in', { turns: TURNS }), output: def('ant-out', { items: arr(sch('ant-item', { texto: S({ minLength: 1 }), support: SUP })) }) },
  medicacoes: { input: def('med-in', { turns: TURNS }), output: def('med-out', {
    items: arr(sch('med-item', { nome: S({ minLength: 1 }), dose: SN, unidade: SN, frequencia: SN, support: SUP })), negados: arr(sch('med-neg', { nome: S({ minLength: 1 }), support: SUP })) }) },
  alergias: { input: def('alg-in', { turns: TURNS }), output: def('alg-out', { items: arr(sch('alg-item', { substancia: S({ minLength: 1 }), status: { type: 'enum', values: ['presente', 'negada'] }, support: SUP })) }) },
  exame_fisico: { input: def('exf-in', { turns: TURNS }), output: def('exf-out', { items: arr(sch('exf-item', { sinal: S({ minLength: 1 }), valor: S({ minLength: 1 }), support: SUP })) }) },
  radar_clinico: { input: def('radar-in', { turns: TURNS }), output: def('radar-out', { alerts: arr(sch('alert', { codigo: S({ minLength: 1 }), mensagem: S({ minLength: 1 }), support: SUP })) }) },
  documentacao: { input: def('doc-in', { sections: SECTIONS }), output: def('doc-out', { document: S({ minLength: 1 }) }) },
  quality_evaluation: { input: def('qe-in', { reference: S({ minLength: 1 }), hypothesis: S() }), output: def('qe-out', { wer: { type: 'number', min: 0 }, cer: { type: 'number', min: 0 } }) },
};

export function assertComponent(id) { if (!COMPONENT_IDS.includes(id)) throw new CoreError('UNKNOWN_COMPONENT', String(id)); return COMPONENTS[id]; }
export const validateInput = (component, input) => validate(assertComponent(component).input, input);
export const validateOutput = (component, output) => validate(assertComponent(component).output, output);
export function assertInput(component, input) {
  const r = validateInput(component, input);
  if (!r.ok) throw new CoreError('INVALID_INPUT', `${component}: ${r.errors.map((e) => e.path + ':' + e.code).join(',')}`);
  return input;
}
export const assertOutput = (component, output) => assertValid(assertComponent(component).output, output);
