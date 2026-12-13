// Dependency-free validator for the subset of JSON Schema used by contracts/nexa-core/radar-event.v2.schema.json (type, enum, const, required, min/max, if/then).
import { readFileSync } from 'node:fs';
export const SCHEMA = JSON.parse(readFileSync(new URL('../contracts/nexa-core/radar-event.v2.schema.json', import.meta.url), 'utf8'));
const typeOk = (t, v) => (Array.isArray(t) ? t : [t]).some((x) => (x === 'integer' ? Number.isInteger(v) : x === 'null' ? v === null : x === 'array' ? Array.isArray(v) : x === 'object' ? v && typeof v === 'object' && !Array.isArray(v) : typeof v === x));
function check(schema, v, path, errs) {
  if ('const' in schema && v !== schema.const) errs.push(`${path}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(v)) errs.push(`${path}: not in enum`);
  if (schema.type && !typeOk(schema.type, v)) { errs.push(`${path}: wrong type`); return; }
  if (typeof v === 'string' && schema.maxLength != null && v.length > schema.maxLength) errs.push(`${path}: too long`);
  if (typeof v === 'number' && schema.minimum != null && v < schema.minimum) errs.push(`${path}: below minimum`);
  if (Array.isArray(v) && schema.maxItems != null && v.length > schema.maxItems) errs.push(`${path}: too many items`);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of schema.required || []) if (!(k in v)) errs.push(`${path}.${k}: required`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in v) check(s, v[k], `${path}.${k}`, errs);
  }
  for (const rule of schema.allOf || []) { const probe = []; check(rule.if, v, path, probe); if (!probe.length) check(rule.then, v, path, errs); }
}
export function validateRadarEvent(payload) { const errs = []; check(SCHEMA, payload, '$', errs); return { ok: errs.length === 0, errors: errs }; }
