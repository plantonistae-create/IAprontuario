// Minimal hand-written schema engine: versioned, strict (unknown fields rejected), no dependencies.
import { CoreError, isIso } from '../lib/util.mjs';

/**
 * @typedef {{type:'string'|'integer'|'number'|'boolean'|'iso'|'sha256'|'array'|'map'|'schema'|'enum',
 *   required?:boolean, nullable?:boolean, values?:string[], min?:number, max?:number, minLength?:number, maxLength?:number,
 *   pattern?:RegExp, items?:Spec, schema?:Schema, of?:Spec, minItems?:number, maxItems?:number, equals?:unknown}} Spec
 * @typedef {{name:string, version:string, fields:Record<string,Spec>, refine?:(obj:any, err:(path:string,code:string,msg?:string)=>void)=>void}} Schema
 * @typedef {{path:string, code:string, message:string}} Issue
 */

/** @param {{name:string, version:string, fields:Record<string,Spec>, refine?:Function}} def @returns {Schema} */
export function defineSchema(def) {
  return { ...def, fields: { schema_version: { type: 'string', equals: def.version, required: def.nested !== true }, ...def.fields } };
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

function checkValue(spec, value, path, issues) {
  const bad = (code, message) => issues.push({ path, code, message: message ?? code });
  if (value === null) { if (!spec.nullable) bad('NULL_NOT_ALLOWED'); return; }
  switch (spec.type) {
    case 'string':
      if (typeof value !== 'string') return bad('TYPE_STRING');
      if (spec.equals !== undefined && value !== spec.equals) return bad('VERSION_MISMATCH', `expected ${spec.equals}`);
      if (spec.minLength !== undefined && value.length < spec.minLength) bad('TOO_SHORT');
      if (spec.maxLength !== undefined && value.length > spec.maxLength) bad('TOO_LONG');
      if (spec.pattern && !spec.pattern.test(value)) bad('PATTERN');
      return;
    case 'enum': if (!spec.values.includes(value)) bad('ENUM'); return;
    case 'integer':
      if (!Number.isInteger(value)) return bad('TYPE_INTEGER');
      if (spec.min !== undefined && value < spec.min) bad('BELOW_MIN');
      if (spec.max !== undefined && value > spec.max) bad('ABOVE_MAX');
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return bad('TYPE_NUMBER');
      if (spec.min !== undefined && value < spec.min) bad('BELOW_MIN');
      if (spec.max !== undefined && value > spec.max) bad('ABOVE_MAX');
      return;
    case 'boolean': if (typeof value !== 'boolean') bad('TYPE_BOOLEAN'); else if (spec.equals !== undefined && value !== spec.equals) bad('BOOLEAN_VALUE'); return;
    case 'iso': if (!isIso(value)) bad('TYPE_ISO_DATE'); return;
    case 'sha256': if (typeof value !== 'string' || !/^[0-9a-f]{64}$/.test(value)) bad('TYPE_SHA256'); return;
    case 'array':
      if (!Array.isArray(value)) return bad('TYPE_ARRAY');
      if (spec.minItems !== undefined && value.length < spec.minItems) bad('TOO_FEW_ITEMS');
      if (spec.maxItems !== undefined && value.length > spec.maxItems) bad('TOO_MANY_ITEMS');
      value.forEach((v, i) => checkValue(spec.items, v, `${path}[${i}]`, issues));
      return;
    case 'map':
      if (!isPlain(value)) return bad('TYPE_OBJECT');
      for (const k of Object.keys(value)) checkValue(spec.of, value[k], `${path}.${k}`, issues);
      return;
    case 'schema': validateInto(spec.schema, value, path, issues); return;
    default: throw new CoreError('SCHEMA_DEFINITION_ERROR', `unknown spec type ${spec.type}`);
  }
}

function validateInto(schema, obj, path, issues) {
  if (!isPlain(obj)) { issues.push({ path: path || '$', code: 'TYPE_OBJECT', message: 'expected object' }); return; }
  for (const key of Object.keys(obj)) {
    if (!Object.hasOwn(schema.fields, key)) issues.push({ path: `${path}.${key}`.replace(/^\./, ''), code: 'UNKNOWN_FIELD', message: `unknown field ${key}` });
  }
  for (const [key, spec] of Object.entries(schema.fields)) {
    const p = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(obj, key) || obj[key] === undefined) { if (spec.required !== false) issues.push({ path: p, code: 'MISSING_FIELD', message: `missing ${key}` }); continue; }
    checkValue(spec, obj[key], p, issues);
  }
  if (schema.refine && issues.length === 0) schema.refine(obj, (p, code, message) => issues.push({ path: p, code, message: message ?? code }));
}

/** @param {Schema} schema @param {unknown} obj @returns {{ok:boolean, errors:Issue[]}} */
export function validate(schema, obj) {
  const errors = [];
  validateInto(schema, obj, '', errors);
  return { ok: errors.length === 0, errors };
}
export function assertValid(schema, obj) {
  const r = validate(schema, obj);
  if (!r.ok) throw new CoreError('SCHEMA_INVALID', `${schema.name}: ${r.errors.map((e) => e.path + ':' + e.code).join(', ')}`, { errors: r.errors });
  return obj;
}
export const codes = (r) => r.errors.map((e) => e.code);

// Shared field specs
export const ID = { type: 'string', pattern: /^[A-Za-z0-9._-]{3,64}$/ };
export const NONEMPTY = { type: 'string', minLength: 1, maxLength: 20000 };
