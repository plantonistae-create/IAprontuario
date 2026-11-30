// Router: per-component provider selection, fallback chain, shadow-compare, mandatory provenance stamping.
// Shadow adapters run on a frozen COPY of the input, their output is only diffed and logged, and no shadow failure or result can alter the returned output.
import { CoreError, deepClone, deepFreeze, canonicalize } from '../lib/util.mjs';
import { COMPONENT_IDS, validateInput, validateOutput } from './contracts.mjs';
import { validateProvenance } from '../schemas/provenance.mjs';

/** Structural diff of two JSON values: list of {path, a, b}. */
export function deepDiff(a, b, path = '$', out = []) {
  if (canonicalize(a) === canonicalize(b)) return out;
  const obj = (v) => v && typeof v === 'object';
  if (!obj(a) || !obj(b) || Array.isArray(a) !== Array.isArray(b)) { out.push({ path, a, b }); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) deepDiff(a[k], b[k], `${path}.${k}`, out);
  return out;
}
const stamp = (a) => ({ provider: a.provider, model: a.model, model_version: a.model_version, pipeline_version: a.pipeline_version, component: a.component, adapter_id: a.id, adapter_kind: a.kind });

/**
 * @param {{registry:ReturnType<import('./registry.mjs').createRegistry>, routes:Record<string,{primary:string, fallbacks?:string[], shadow?:string|null}>}} cfg
 */
export function createRouter({ registry, routes }) {
  for (const [component, r] of Object.entries(routes)) {
    if (!COMPONENT_IDS.includes(component)) throw new CoreError('ROUTE_INVALID', `unknown component ${component}`);
    for (const id of [r.primary, ...(r.fallbacks ?? []), ...(r.shadow ? [r.shadow] : [])]) if (registry.get(id).component !== component) throw new CoreError('ROUTE_INVALID', `${id} is not a ${component} adapter`);
  }
  const shadowLog = [];
  async function attempt(adapter, input, ctx) {
    try {
      const out = await adapter.run(input, ctx);
      const v = validateOutput(adapter.component, out);
      if (!v.ok) return { status: 'invalid_output', code: v.errors[0].code, detail: v.errors[0].path };
      return { status: 'ok', out };
    } catch (e) { return { status: 'error', code: e?.code ?? e?.name ?? 'ERROR' }; }
  }
  return {
    shadowLog,
    async run(component, input, ctx = {}) {
      const route = routes[component];
      if (!route) throw new CoreError('NO_ROUTE', component);
      const iv = validateInput(component, input);
      if (!iv.ok) throw new CoreError('INVALID_INPUT', iv.errors.map((e) => e.path + ':' + e.code).join(','));
      const attempts = [], chain = [route.primary, ...(route.fallbacks ?? [])];
      let used = null, output = null;
      for (const id of chain) {
        const adapter = registry.get(id), r = await attempt(adapter, deepFreeze(deepClone(input)), ctx);
        attempts.push({ adapter_id: id, status: r.status, ...(r.code ? { code: r.code } : {}) });
        if (r.status === 'ok') { used = adapter; output = r.out; break; }
      }
      if (!used) throw new CoreError('ALL_ADAPTERS_FAILED', component, { attempts });
      const provenance = stamp(used), pv = validateProvenance({ provider: used.provider, model: used.model, model_version: used.model_version, pipeline_version: used.pipeline_version });
      if (!pv.ok) throw new CoreError('PROVENANCE_INCOMPLETE', component);
      let shadow = null;
      if (route.shadow && route.shadow !== used.id) {
        const sa = registry.get(route.shadow), r = await attempt(sa, deepFreeze(deepClone(input)), ctx);
        shadow = { adapter_id: sa.id, status: r.status, provenance: stamp(sa), diff: r.status === 'ok' ? deepDiff(output, r.out) : [], ...(r.code ? { code: r.code } : {}) };
        shadow.identical = r.status === 'ok' && shadow.diff.length === 0;
        shadowLog.push({ component, primary: used.id, ...shadow });
      }
      return { component, output, provenance, route: { used: used.id, attempts }, shadow };
    },
  };
}
