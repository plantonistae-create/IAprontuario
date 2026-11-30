// Adapter registry: validates adapter metadata (including mandatory provenance fields) at registration time.
import { COMPONENT_IDS, ADAPTER_KINDS } from './contracts.mjs';
import { validateProvenance } from '../schemas/provenance.mjs';
import { CoreError } from '../lib/util.mjs';
import { createFakeAdapters } from './adapters/fake.mjs';
import { createRuleBasedAdapters } from './adapters/rule-based.mjs';
import { createApiChatgptAdapters } from './adapters/api-chatgpt.mjs';

export function adapterProblems(a) {
  const p = [];
  if (!a || typeof a !== 'object') return ['ADAPTER_NOT_OBJECT'];
  if (typeof a.id !== 'string' || !/^[a-z0-9_.-]{3,80}$/.test(a.id)) p.push('ADAPTER_ID_INVALID');
  if (!COMPONENT_IDS.includes(a.component)) p.push('ADAPTER_COMPONENT_UNKNOWN');
  if (!ADAPTER_KINDS.includes(a.kind)) p.push('ADAPTER_KIND_UNKNOWN');
  if (typeof a.run !== 'function') p.push('ADAPTER_RUN_MISSING');
  const pv = validateProvenance({ provider: a.provider, model: a.model, model_version: a.model_version, pipeline_version: a.pipeline_version });
  if (!pv.ok) p.push(...pv.errors.map((e) => `PROVENANCE_${e.code}:${e.path}`));
  return p;
}

export function createRegistry() {
  const map = new Map();
  return {
    register(adapter) {
      const p = adapterProblems(adapter);
      if (p.length) throw new CoreError('ADAPTER_REJECTED', p.join(','), { problems: p });
      if (map.has(adapter.id)) throw new CoreError('ADAPTER_DUPLICATE', adapter.id);
      map.set(adapter.id, Object.freeze({ ...adapter }));
      return this;
    },
    get(id) { const a = map.get(id); if (!a) throw new CoreError('ADAPTER_NOT_FOUND', id); return a; },
    has: (id) => map.has(id),
    list: (component) => [...map.values()].filter((a) => !component || a.component === component).sort((x, y) => (x.id < y.id ? -1 : 1)),
  };
}
/** Default registry for tests/benchmarks: fakes, rule-based baselines and un-clienteded api_chatgpt stubs (which refuse to run). */
export function createDefaultRegistry() {
  const r = createRegistry();
  for (const a of [...createFakeAdapters(), ...createRuleBasedAdapters(), ...createApiChatgptAdapters(COMPONENT_IDS)]) r.register(a);
  return r;
}
