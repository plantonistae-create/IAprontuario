// S8.0 adapters: shared gate. Every adapter is DISABLED BY DEFAULT and refuses to run (throws) unless the explicit config object says
// enabled:true AND a transport object was injected. No adapter in this tree can open a socket: real network transports are NOT written.
// A transport is any object with `request(req) -> Promise<res>` (object stores) or the fs-like surface in fs-transport.mjs.
import { PresError } from '../util.mjs';

/** Default config: everything off. Callers must spread and flip `enabled` explicitly. */
export const defaultAdapterConfig = (extra = {}) => Object.freeze({ enabled: false, ...extra });

/** Throws ADAPTER_DISABLED / ADAPTER_NO_TRANSPORT. `kind`: 'request' (object-store transports) or a list of required method names. */
export function assertAdapterReady(config, transport, required = ['request']) {
  if (!config || typeof config !== 'object' || config.enabled !== true) throw new PresError('ADAPTER_DISABLED', 'config.enabled must be exactly true');
  if (!transport || typeof transport !== 'object') throw new PresError('ADAPTER_NO_TRANSPORT', 'a transport must be injected');
  for (const m of required) if (typeof transport[m] !== 'function') throw new PresError('ADAPTER_NO_TRANSPORT', `transport.${m} missing`);
}

/** Frozen copy so later mutation of the caller's object cannot flip the gate; `live` lets tests/ops disable at runtime via disable(). */
export class AdapterGate {
  #cfg; #t; #required; #off = false;
  constructor(config, transport, required) { this.#cfg = Object.freeze({ ...config }); this.#t = transport; this.#required = required; assertAdapterReady(this.#cfg, transport, required); }
  get config() { return this.#cfg; }
  /** Called before EVERY operation. */
  open() { if (this.#off) throw new PresError('ADAPTER_DISABLED', 'disabled at runtime'); assertAdapterReady(this.#cfg, this.#t, this.#required); return this.#t; }
  disable() { this.#off = true; }
}

export const statusError = (res, what) => new PresError(res.status === 429 || res.status === 503 || res.status === 500 ? 'PROVIDER_UNAVAILABLE' : res.status === 403 || res.status === 401 ? 'FORBIDDEN' : 'PROVIDER_ERROR', `${what} -> ${res.status}`);
