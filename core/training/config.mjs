// Training config + model registry schemas (strict: unknown fields rejected, so a config cannot smuggle its own license claims).
import { defineSchema, validate } from '../schemas/engine.mjs';
import { TASKS } from '../schemas/rights-grant.mjs';

const nested = (name, fields) => ({ type: 'schema', schema: defineSchema({ nested: true, name, version: `nexa-core-${name}-v1`, fields }) });
const POS = { type: 'integer', min: 1 };
export const TrainingConfigSchema = defineSchema({
  name: 'training-config', version: 'nexa-core-training-config-v1',
  fields: {
    method: { type: 'enum', values: ['lora', 'qlora'] }, task: { type: 'enum', values: TASKS },
    model: nested('train-model', { id: { type: 'string', minLength: 3, maxLength: 120 } }),
    dataset: nested('train-dataset', { dir: { type: 'string', minLength: 1, maxLength: 500 }, format: { type: 'enum', values: ['chat', 'instruction'] }, train_split: { type: 'enum', values: ['train'] }, eval_split: { type: 'enum', values: ['validation'] } }),
    hyperparameters: nested('train-hparams', { lora_r: POS, lora_alpha: POS, lora_dropout: { type: 'number', min: 0, max: 0.5 }, target_modules: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 60 }, minItems: 1 },
      learning_rate: { type: 'number', min: 1e-8, max: 1 }, epochs: POS, per_device_batch_size: POS, gradient_accumulation_steps: POS, max_seq_len: POS, seed: { type: 'integer', min: 0 } }),
    quantization: { type: 'schema', nullable: true, schema: defineSchema({ nested: true, name: 'train-quant', version: 'nexa-core-train-quant-v1', fields: { bits: { type: 'integer', min: 4, max: 8 }, quant_type: { type: 'enum', values: ['nf4', 'fp4'] }, double_quant: { type: 'boolean' } } }) },
    output_dir: { type: 'string', minLength: 1, maxLength: 500 },
  },
  refine(o, err) {
    if (o.method === 'qlora' && !o.quantization) err('quantization', 'QLORA_REQUIRES_QUANTIZATION');
    if (o.method === 'lora' && o.quantization) err('quantization', 'LORA_FORBIDS_QUANTIZATION');
  },
});
export const validateTrainingConfig = (o) => validate(TrainingConfigSchema, o);

const FLAG = { type: 'boolean' };
const TRI = { type: 'enum', values: ['yes', 'conditional', 'no', 'UNVERIFIED'] };
const T200 = { type: 'string', minLength: 1, maxLength: 1200 };
/** What an OFFICIAL source showed (inputs to a human license review; never approvals). */
export const LicenseFactsSchema = defineSchema({ nested: true, name: 'license-facts', version: 'nexa-core-license-facts-v1',
  fields: { license_name: T200, spdx: { type: 'string', maxLength: 60, nullable: true }, commercial_use: TRI, finetune_allowed: TRI, redistribution_of_derivatives: TRI, gated_access: TRI, acceptable_use_policy_notes: T200, rights_basis: T200 } });
export const ModelEntrySchema = defineSchema({
  nested: true, name: 'model-entry', version: 'nexa-core-model-entry-v1',
  fields: { license_facts: { type: 'schema', schema: LicenseFactsSchema, required: false }, source_url: { type: 'string', maxLength: 300, nullable: true, required: false }, retrieved_at: { type: 'iso', nullable: true, required: false },
    verification_status: { type: 'enum', values: ['VERIFIED_OFFICIAL', 'UNVERIFIED'], required: false }, params_b: { type: 'number', min: 0, nullable: true, required: false }, params_basis: { type: 'string', maxLength: 60, nullable: true, required: false },
    quantized_4bit_gb_estimate: { type: 'number', min: 0, nullable: true, required: false }, notes: { type: 'string', maxLength: 1200, required: false }, id: { type: 'string', minLength: 3, maxLength: 120 }, family: { type: 'string', maxLength: 60 }, task_family: { type: 'string', maxLength: 60 }, license_id: { type: 'string', minLength: 1, maxLength: 120 },
    license_reviewed: FLAG, commercial_use: FLAG, fine_tuning_allowed: FLAG, redistribution_allowed: FLAG,
    reviewed_by: { type: 'string', minLength: 3, maxLength: 200, nullable: true }, reviewed_at: { type: 'iso', nullable: true }, license_evidence_ref: { type: 'string', minLength: 3, maxLength: 500, nullable: true } },
});
export const ModelRegistrySchema = defineSchema({
  name: 'model-registry', version: 'nexa-core-model-registry-v1',
  fields: { note: { type: 'string', maxLength: 1000 }, models: { type: 'array', items: { type: 'schema', schema: ModelEntrySchema }, maxItems: 200 } },
  refine(o, err) { const ids = o.models.map((m) => m.id); if (new Set(ids).size !== ids.length) err('models', 'DUPLICATE_MODEL_ID'); },
});
export const validateRegistry = (o) => validate(ModelRegistrySchema, o);
