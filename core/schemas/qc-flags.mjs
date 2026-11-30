import { defineSchema, validate, ID } from './engine.mjs';

export const QC_CODES = ['SCHEMA_INVALID', 'NOT_SYNTHETIC', 'DUPLICATE_RECORD_ID', 'PII_DETECTED', 'DUPLICATE_EXACT', 'NEAR_DUPLICATE', 'RIGHTS_BLOCKED', 'MISSING_PROVENANCE', 'LABEL_MACHINE_GENERATED', 'EMPTY_TEXT', 'SPLIT_CONFLICT'];
export const QcFlagSchema = defineSchema({
  nested: true, name: 'qc-flag', version: 'nexa-core-qc-flag-v1',
  fields: { code: { type: 'enum', values: QC_CODES }, severity: { type: 'enum', values: ['info', 'warn', 'block'] }, detail: { type: 'string', maxLength: 300 } },
});
export const QcFlagsSchema = defineSchema({
  name: 'qc-flags', version: 'nexa-core-qc-flags-v1',
  fields: { record_id: ID, flags: { type: 'array', items: { type: 'schema', schema: QcFlagSchema }, maxItems: 100 } },
});
export const validateQcFlags = (o) => validate(QcFlagsSchema, o);
export const isBlocked = (qc) => qc.flags.some((f) => f.severity === 'block');
