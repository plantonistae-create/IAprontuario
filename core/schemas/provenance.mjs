import { defineSchema, validate } from './engine.mjs';
import { UNREPORTED } from '../lib/util.mjs';

const REQ = { type: 'string', minLength: 1, maxLength: 200 };
export const PROVENANCE_KEYS = ['provider', 'model', 'model_version', 'pipeline_version'];
/** Mandatory provenance: provider, model, model_version, pipeline_version; 'unreported'-like values are rejected. */
export const ProvenanceSchema = defineSchema({
  nested: true, name: 'provenance', version: 'nexa-core-provenance-v1',
  fields: { provider: REQ, model: REQ, model_version: REQ, pipeline_version: REQ },
  refine(o, err) { for (const k of PROVENANCE_KEYS) if (UNREPORTED.has(o[k].trim().toLowerCase())) err(k, 'PROVENANCE_UNREPORTED'); },
});
export const validateProvenance = (o) => validate(ProvenanceSchema, o);
