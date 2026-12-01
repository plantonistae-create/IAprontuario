// SECONDARY storage adapter, Supabase-Storage-LIKE semantics (independent from the S3-like primary: no versions, no lock, folder-wise listing,
// upsert flag, 409 on duplicate, quirky 400/404 body). Injected transport only. Because this API has no content-addressed checksum, head() computes
// sha256 from a GET; the replicator's own readback therefore remains the integrity authority.
import { PresError, sha256 } from '../util.mjs';
import { checkKey, assertDeleteGuard } from '../providers.mjs';
import { AdapterGate, statusError } from './common.mjs';

const enc = (key) => key.split('/').map(encodeURIComponent).join('/');
const isMissing = (res) => { if (res.status === 404) return true; if (res.status === 400) { try { return JSON.parse(res.body.toString()).statusCode === '404'; } catch { return false; } } return false; };

export class StorageLikeProvider {
  constructor(config, transport) {
    this.gate = new AdapterGate(config, transport, ['request']);
    this.name = config.name ?? 'storage-like'; this.bucket = config.bucket; this.capabilities = Object.freeze({ versioning: false, objectLock: false, putIfAbsent: true, nativeChecksum: false });
    if (!/^[a-z0-9_-]{1,63}$/.test(this.bucket ?? '')) throw new PresError('BAD_CONFIG', 'bucket');
  }
  #req(method, path, { headers = {}, body = null } = {}) { const t = this.gate.open(); return t.request({ method, path, headers, body }); }
  async put(key, bytes, { overwrite = false } = {}) {
    checkKey(key); if (!(bytes instanceof Uint8Array)) throw new PresError('BAD_BYTES'); const b = Buffer.from(bytes), digest = sha256(b);
    const res = await this.#req('POST', `/object/${this.bucket}/${enc(key)}`, { headers: { 'x-upsert': overwrite ? 'true' : 'false', 'content-type': 'application/octet-stream' }, body: b });
    if (res.status === 409) { const cur = await this.get(key); if (cur && sha256(cur) === digest) return { key, size: b.length, sha256: digest, existed: true }; throw new PresError('EXISTS_DIFFERENT', key); }
    if (res.status === 403 && overwrite) throw new PresError('FORBIDDEN', 'upsert not permitted for this role');
    if (res.status !== 200) throw statusError(res, `put ${key}`);
    return { key, size: b.length, sha256: digest, existed: false };
  }
  async get(key) { checkKey(key); const r = await this.#req('GET', `/object/${this.bucket}/${enc(key)}`); if (isMissing(r)) return null; if (r.status !== 200) throw statusError(r, `get ${key}`); return Buffer.from(r.body); }
  async head(key) { const v = await this.get(key); return v ? { size: v.length, sha256: sha256(v) } : null; }
  /** Folder-wise API: walk folders (id === null) recursively with offset pagination. */
  async list(prefix = '') {
    const out = []; const pageSize = this.gate.config.pageSize ?? 100;
    const walk = async (folder) => {
      for (let offset = 0; ; offset += pageSize) {
        const r = await this.#req('POST', `/object/list/${this.bucket}`, { headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ prefix: folder, limit: pageSize, offset })) });
        if (r.status !== 200) throw statusError(r, 'list'); const page = JSON.parse(r.body.toString());
        for (const e of page) { const full = folder ? `${folder}/${e.name}` : e.name; if (e.id === null) await walk(full); else out.push(full); }
        if (page.length < pageSize) return;
      }
    };
    const slash = prefix.lastIndexOf('/'); await walk(slash >= 0 ? prefix.slice(0, slash) : ''); return out.filter((k) => k.startsWith(prefix)).sort();
  }
  /** Hard delete (this API has no versions): only with the retention guard AND a service-role transport. */
  async delete(key, guard) {
    assertDeleteGuard(guard); checkKey(key); const had = await this.head(key);
    const r = await this.#req('DELETE', `/object/${this.bucket}`, { headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify({ prefixes: [key] })) });
    if (r.status === 403) throw new PresError('FORBIDDEN', 'delete not permitted for this role'); if (r.status !== 200) throw statusError(r, `delete ${key}`); return !!had;
  }
  disable() { this.gate.disable(); }
}
