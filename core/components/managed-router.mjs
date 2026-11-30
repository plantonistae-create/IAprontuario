// Managed router (S7.9): per-component provider routing with VERSIONED configs (activate / rollback), per-adapter circuit breaker, per-attempt timeout,
// deterministic fallback chain that ALWAYS ends at the current-API adapter (api_chatgpt.<component>, a stub without an injected client), shadow mode that can never
// alter the served output, and complete provenance stamping (provider, model, model_version, pipeline_version + config version/digest). Offline; no network code.
import { CoreError, deepClone, deepFreeze, digestOf, canonicalize } from '../lib/util.mjs';
import { COMPONENT_IDS, validateInput, validateOutput } from './contracts.mjs';
import { validateProvenance } from '../schemas/provenance.mjs';
import { deepDiff } from './router.mjs';

const SEMVER = /^\d+\.\d+\.\d+$/, cmpV = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
export const DEFAULT_ROUTE_LIMITS = { timeout_ms: 2000, failure_threshold: 3, cooldown_ms: 30000 };
export const apiFallbackId = (component) => `api_chatgpt.${component}`;

/** @returns {string[]} problems; [] when the config is valid for this registry */
export function configProblems(config, registry) {
  const p = [];
  if (!config || typeof config !== 'object') return ['CONFIG_NOT_OBJECT'];
  if (!SEMVER.test(config.config_version ?? '')) p.push('CONFIG_VERSION_INVALID');
  if (!config.components || typeof config.components !== 'object') return [...p, 'CONFIG_COMPONENTS_MISSING'];
  for (const [c, r] of Object.entries(config.components)) {
    if (!COMPONENT_IDS.includes(c)) { p.push(`COMPONENT_UNKNOWN:${c}`); continue; }
    for (const id of [r.primary, ...(r.fallbacks ?? []), ...(r.shadow ? [r.shadow] : [])]) { if (!registry.has(id)) p.push(`ADAPTER_NOT_FOUND:${id}`); else if (registry.get(id).component !== c) p.push(`ADAPTER_WRONG_COMPONENT:${id}`); }
    if (!registry.has(apiFallbackId(c))) p.push(`API_FALLBACK_NOT_REGISTERED:${c}`);
    for (const k of ['timeout_ms', 'failure_threshold', 'cooldown_ms']) if (r[k] !== undefined && !(Number.isInteger(r[k]) && r[k] > 0)) p.push(`LIMIT_INVALID:${c}.${k}`);
    if (r.shadow && r.shadow === r.primary) p.push(`SHADOW_EQUALS_PRIMARY:${c}`);
  }
  return p;
}
const stamp = (a, cfg) => ({ provider: a.provider, model: a.model, model_version: a.model_version, pipeline_version: a.pipeline_version, component: a.component, adapter_id: a.id, adapter_kind: a.kind, config_version: cfg.config_version, config_digest: cfg.digest });

/** @param {{registry, clock?:()=>number, timers?:{setTimeout:Function, clearTimeout:Function}}} o */
export function createManagedRouter({ registry, clock = () => Date.now(), timers = { setTimeout, clearTimeout } }) {
  const history = []; let active = null; const breakers = new Map(); const shadowLog = [];
  const br = (id) => { if (!breakers.has(id)) breakers.set(id, { failures: 0, openedAt: null, state: 'closed' }); return breakers.get(id); };
  const limits = (c) => ({ ...DEFAULT_ROUTE_LIMITS, ...Object.fromEntries(Object.entries(active.components[c]).filter(([k]) => k in DEFAULT_ROUTE_LIMITS)) });
  const allowed = (id, lim) => { const b = br(id); if (b.state === 'open') { if (clock() - b.openedAt >= lim.cooldown_ms) { b.state = 'half_open'; return true; } return false; } return true; };
  const ok = (id) => { const b = br(id); b.failures = 0; b.state = 'closed'; b.openedAt = null; };
  const bad = (id, lim) => { const b = br(id); b.failures++; if (b.state === 'half_open' || b.failures >= lim.failure_threshold) { b.state = 'open'; b.openedAt = clock(); } };
  async function attempt(adapter, input, ctx, lim) {
    let timer;
    try {
      const out = await Promise.race([Promise.resolve().then(() => adapter.run(input, ctx)), new Promise((_, rej) => { timer = timers.setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ADAPTER_TIMEOUT' })), lim.timeout_ms); })]);
      const v = validateOutput(adapter.component, out);
      if (!v.ok) return { status: 'invalid_output', code: v.errors[0].code };
      return { status: 'ok', out };
    } catch (e) { return { status: e?.code === 'ADAPTER_TIMEOUT' ? 'timeout' : 'error', code: e?.code ?? e?.name ?? 'ERROR' }; } finally { timers.clearTimeout(timer); }
  }
  return {
    shadowLog,
    /** Activate a new config version (strictly increasing). Invalid configs are refused and the active one stays. */
    activate(config) {
      const p = configProblems(config, registry);
      if (p.length) throw new CoreError('CONFIG_REJECTED', p.join(','), { problems: p });
      if (active && cmpV(config.config_version, active.config_version) <= 0) throw new CoreError('CONFIG_VERSION_NOT_INCREASING', `${config.config_version} <= ${active.config_version}`);
      const frozen = deepFreeze({ ...deepClone(config), digest: digestOf(config) }); history.push(frozen); active = frozen; return { config_version: frozen.config_version, digest: frozen.digest };
    },
    /** Roll back to the previous config version; the bad one stays in history for audit. */
    rollback() { if (history.length < 2) throw new CoreError('NO_PREVIOUS_CONFIG'); history.pop(); active = history.at(-1); return { config_version: active.config_version, digest: active.digest }; },
    activeConfig: () => active, history: () => history.map((h) => ({ config_version: h.config_version, digest: h.digest })),
    breakerState: (id) => ({ ...br(id) }),
    async run(component, input, ctx = {}) {
      if (!active) throw new CoreError('NO_ACTIVE_CONFIG');
      const route = active.components[component]; if (!route) throw new CoreError('NO_ROUTE', component);
      const iv = validateInput(component, input); if (!iv.ok) throw new CoreError('INVALID_INPUT', iv.errors.map((e) => e.path + ':' + e.code).join(','));
      const lim = limits(component), chain = [...new Set([route.primary, ...(route.fallbacks ?? []), apiFallbackId(component)])], attempts = [];
      let used = null, output = null;
      for (const id of chain) {
        if (!allowed(id, lim)) { attempts.push({ adapter_id: id, status: 'skipped_breaker_open' }); continue; }
        const a = registry.get(id), r = await attempt(a, deepFreeze(deepClone(input)), ctx, lim);
        if (r.status === 'ok' && !validateProvenance({ provider: a.provider, model: a.model, model_version: a.model_version, pipeline_version: a.pipeline_version }).ok) { attempts.push({ adapter_id: id, status: 'invalid_provenance' }); bad(id, lim); continue; }
        attempts.push({ adapter_id: id, status: r.status, ...(r.code ? { code: r.code } : {}) });
        if (r.status === 'ok') { ok(id); used = a; output = r.out; break; }
        bad(id, lim);
      }
      if (!used) throw new CoreError('ALL_ADAPTERS_FAILED', component, { attempts });
      let shadow = null;
      if (route.shadow && route.shadow !== used.id) {
        const sid = route.shadow;
        if (!allowed(sid, lim)) shadow = { adapter_id: sid, status: 'skipped_breaker_open', identical: false, diff: [] };
        else {
          const sa = registry.get(sid), r = await attempt(sa, deepFreeze(deepClone(input)), ctx, lim);
          if (r.status === 'ok') ok(sid); else bad(sid, lim);
          shadow = { adapter_id: sid, status: r.status, provenance: stamp(sa, active), diff: r.status === 'ok' ? deepDiff(output, r.out) : [], ...(r.code ? { code: r.code } : {}) };
          shadow.identical = r.status === 'ok' && shadow.diff.length === 0;
        }
        shadowLog.push({ component, primary: used.id, ...shadow });
      }
      return { component, output, provenance: stamp(used, active), route: { used: used.id, attempts, fallback_used: used.id !== route.primary }, shadow };
    },
  };
}
export { canonicalize };
