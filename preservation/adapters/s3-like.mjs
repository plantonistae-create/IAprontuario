// PRIMARY storage adapter, S3-like semantics, over an INJECTED transport (no network code here).
// Provider interface (put/get/head/list/delete) + extras the S3 model gives for free: put-if-absent, versions, restore-from-version,
// object lock (retention applied on every put when configured), legal hold. Delete = delete marker (data versions kept);
// permanent version removal is a separate, doubly guarded call (retention module guard + MFA-like token) and is refused by the server while locked.
import { PresError, sha256 } from '../util.mjs';
import { checkKey, assertDeleteGuard } from '../providers.mjs';
import { AdapterGate, statusError } from './common.mjs';

const enc = (key) => key.split('/').map(encodeURIComponent).join('/');

export class S3LikeProvider {
  /**
   * @param {{enabled:boolean, name?:string, bucket:string, retention?:{mode:'COMPLIANCE'|'GOVERNANCE', days:number}, pageSize?:number, now?:()=>number}} config
   * @param {{request:(r:{method:string,path:string,headers?:object,body?:Buffer|null})=>Promise<{status:number,headers:object,body:Buffer}>}} transport
   */
  constructor(config, transport) {
    this.gate = new AdapterGate(config, transport, ['request']);
    this.name = config.name ?? 's3-like'; this.bucket = config.bucket; this.capabilities = Object.freeze({ versioning: true, objectLock: true, putIfAbsent: true, nativeChecksum: true });
    if (!/^[a-z0-9.-]{1,63}$/.test(this.bucket ?? '')) throw new PresError('BAD_CONFIG', 'bucket');
  }
  #req(method, key, { query = '', headers = {}, body = null } = {}) {
    const t = this.gate.open(); const path = `/${this.bucket}${key === null ? '' : `/${enc(key)}`}${query ? `?${query}` : ''}`;
    return t.request({ method, path, headers, body });
  }
  #retHeaders() {
    const r = this.gate.config.retention; if (!r) return {};
    if (typeof this.gate.config.now !== 'function') throw new PresError('BAD_CONFIG', 'config.now() (injected clock) is required with retention');
    const until = new Date(this.gate.config.now() + r.days * 86_400_000).toISOString();
    return { 'x-amz-object-lock-mode': r.mode, 'x-amz-object-lock-retain-until-date': until };
  }
  async put(key, bytes, { overwrite = false } = {}) {
    checkKey(key); if (!(bytes instanceof Uint8Array)) throw new PresError('BAD_BYTES'); const b = Buffer.from(bytes), digest = sha256(b);
    const headers = { 'x-amz-content-sha256': digest, ...this.#retHeaders(), ...(overwrite ? {} : { 'if-none-match': '*' }) };
    const res = await this.#req('PUT', key, { headers, body: b });
    if (res.status === 412) { // exists: idempotent if identical, else conflict
      const cur = await this.head(key);
      if (cur && cur.sha256 === digest) return { key, size: b.length, sha256: digest, existed: true };
      throw new PresError('EXISTS_DIFFERENT', key);
    }
    if (res.status !== 200) throw statusError(res, `put ${key}`);
    if (res.headers.etag !== digest) throw new PresError('PARTIAL_WRITE', `etag mismatch for ${key}`); // server stored something else
    return { key, size: b.length, sha256: digest, existed: false, versionId: res.headers['x-amz-version-id'] };
  }
  async get(key) { checkKey(key); const r = await this.#req('GET', key); if (r.status === 404) return null; if (r.status !== 200) throw statusError(r, `get ${key}`); return Buffer.from(r.body); }
  async head(key) { checkKey(key); const r = await this.#req('HEAD', key); if (r.status === 404) return null; if (r.status !== 200) throw statusError(r, `head ${key}`); return { size: Number(r.headers['content-length']), sha256: r.headers.etag }; }
  async list(prefix = '') {
    const out = []; let token = '';
    for (let guard = 0; guard < 100000; guard++) {
      const q = `list-type=2&prefix=${encodeURIComponent(prefix)}&max-keys=${this.gate.config.pageSize ?? 1000}${token ? `&continuation-token=${encodeURIComponent(token)}` : ''}`;
      const r = await this.#req('GET', null, { query: q }); if (r.status !== 200) throw statusError(r, 'list');
      const j = JSON.parse(r.body.toString()); out.push(...j.keys); if (!j.isTruncated) return out.sort(); token = j.nextContinuationToken;
    }
    throw new PresError('LIST_RUNAWAY');
  }
  /** Soft delete (delete marker). Needs the retention-module guard like every provider. Data versions remain restorable. */
  async delete(key, guard) {
    assertDeleteGuard(guard); checkKey(key); const had = await this.head(key);
    const r = await this.#req('DELETE', key); if (r.status !== 204 && r.status !== 200) throw statusError(r, `delete ${key}`); return !!had;
  }
  async listVersions(prefix = '') { const r = await this.#req('GET', null, { query: `versions&prefix=${encodeURIComponent(prefix)}` }); if (r.status !== 200) throw statusError(r, 'versions'); return JSON.parse(r.body.toString()).versions; }
  async getVersion(key, versionId) { checkKey(key); const r = await this.#req('GET', key, { query: `versionId=${encodeURIComponent(versionId)}` }); if (r.status === 404) return null; if (r.status !== 200) throw statusError(r, 'getVersion'); return Buffer.from(r.body); }
  /** Copy-forward restore: re-puts an older version's bytes as a NEW version (never deletes anything). */
  async restoreVersion(key, versionId) { const b = await this.getVersion(key, versionId); if (!b) throw new PresError('NO_SUCH_VERSION', key); return this.put(key, b, { overwrite: true }); }
  async setLegalHold(key, on) { checkKey(key); const r = await this.#req('PUT', key, { query: 'legal-hold', headers: { 'x-amz-object-lock-legal-hold': on ? 'ON' : 'OFF' } }); if (r.status !== 200) throw statusError(r, 'legal-hold'); return true; }
  /** Permanent removal of one version. Refused client-side without the guard, server-side while locked / without MFA token. */
  async purgeVersion(key, versionId, guard, { mfa = null, bypassGovernance = false } = {}) {
    assertDeleteGuard(guard); checkKey(key);
    const headers = { ...(mfa ? { 'x-amz-mfa': mfa } : {}), ...(bypassGovernance ? { 'x-amz-bypass-governance-retention': 'true' } : {}) };
    const r = await this.#req('DELETE', key, { query: `versionId=${encodeURIComponent(versionId)}`, headers });
    if (r.status === 403) throw new PresError('FORBIDDEN', `purge ${key}@${versionId}: ${JSON.parse(r.body.toString() || '{}').reason ?? 'denied'}`);
    if (r.status !== 204) throw statusError(r, 'purge'); return true;
  }
  /** Emergency brake (needs the 'freeze' permission; lifting needs 'unfreeze'). While frozen the server refuses PUT/DELETE from principals without 'bypass-freeze'. */
  async setFrozen(on) { const r = await this.#req('PUT', null, { query: `freeze=${on ? 'on' : 'off'}` }); if (r.status !== 200) throw statusError(r, 'freeze'); return on; }
  disable() { this.gate.disable(); }
}
