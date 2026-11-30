// Pure in-process fake of an S3-LIKE object API (NOT wire compatible with AWS: no SigV4, JSON listings, simplified headers).
// Emulated semantics: versioning (version ids, delete markers), put-if-absent (If-None-Match:*), object lock (COMPLIANCE/GOVERNANCE retention,
// legal hold, bucket default retention, retention can only be extended), governance bypass permission, MFA-delete-like guard (6-digit code from a
// shared secret and the injected clock), principals with explicit permissions. No network. Used through memory transport or the loopback HTTP wrapper in tests.
import { createHash, createHmac } from 'node:crypto';

const sha = (b) => createHash('sha256').update(b).digest('hex');
const H = (o = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), String(v)]));
const json = (status, obj, headers = {}) => ({ status, headers: H({ 'content-type': 'application/json', ...headers }), body: Buffer.from(JSON.stringify(obj)) });
const empty = (status, headers = {}) => ({ status, headers: H(headers), body: Buffer.alloc(0) });
export const mfaCode = (secret, nowMs) => (parseInt(createHmac('sha256', secret).update(String(Math.floor(nowMs / 30000))).digest().readUInt32BE(0), 10) % 1_000_000).toString().padStart(6, '0');

export function createS3Fake({ now, bucket = 'b', principals = {}, mfaDelete = false, mfaSecret = 'fake-mfa-secret', mfaSerial = 'mfa-1', defaultRetention = null, maxKeys = 1000 } = {}) {
  const store = new Map(); // key -> [{versionId, bytes|null (delete marker), sha, created, retention:{mode,until}|null, legalHold}]
  const log = []; let vseq = 0;
  const cfg = { mfaDelete, defaultRetention, versioning: true, frozen: false };
  const can = (p, perm) => !!principals[p]?.includes(perm);
  const who = (req) => { const t = req.headers['x-principal']; return t && principals[t] ? t : null; };
  const locked = (v) => {
    if (v.legalHold) return 'LEGAL_HOLD';
    if (v.retention && v.retention.until > now()) return v.retention.mode === 'COMPLIANCE' ? 'RETENTION_COMPLIANCE' : 'RETENTION_GOVERNANCE';
    return null;
  };
  const parseRet = (req) => {
    const mode = req.headers['x-amz-object-lock-mode'], until = req.headers['x-amz-object-lock-retain-until-date'];
    if (mode && until) return { mode, until: Date.parse(until) };
    if (cfg.defaultRetention) return { mode: cfg.defaultRetention.mode, until: now() + cfg.defaultRetention.days * 86_400_000 };
    return null;
  };
  const current = (key) => { const vs = store.get(key); return vs?.length ? vs[vs.length - 1] : null; };

  function handle(req) {
    const p = who(req); const url = new URL(req.path, 'file:///'); const parts = url.pathname.split('/').filter(Boolean);
    log.push({ method: req.method, path: req.path, principal: p });
    if (!p) return json(403, { code: 'AccessDenied', reason: 'unknown principal' });
    if (parts[0] !== bucket) return json(404, { code: 'NoSuchBucket' });
    const key = decodeURIComponent(parts.slice(1).join('/')), q = url.searchParams;
    try {
      if (!key) {
        if (req.method === 'GET' && q.has('versions')) { if (!can(p, 'list')) return json(403, { code: 'AccessDenied' }); const prefix = q.get('prefix') ?? ''; const out = []; for (const [k, vs] of [...store].sort(([a], [b]) => (a < b ? -1 : 1))) if (k.startsWith(prefix)) vs.forEach((v, i) => out.push({ key: k, versionId: v.versionId, isDeleteMarker: v.bytes === null, isLatest: i === vs.length - 1, size: v.bytes?.length ?? 0, sha256: v.sha, retention: v.retention, legalHold: v.legalHold })); return json(200, { versions: out }); }
        if (req.method === 'GET') { // list v2
          if (!can(p, 'list')) return json(403, { code: 'AccessDenied' });
          const prefix = q.get('prefix') ?? '', after = q.get('continuation-token') ?? '', max = Math.min(+(q.get('max-keys') ?? maxKeys), maxKeys);
          const keys = [...store].filter(([k, vs]) => k.startsWith(prefix) && vs[vs.length - 1].bytes !== null && k > after).map(([k]) => k).sort();
          const page = keys.slice(0, max); return json(200, { keys: page, isTruncated: keys.length > max, nextContinuationToken: keys.length > max ? page[page.length - 1] : null });
        }
        if (req.method === 'PUT' && q.has('freeze')) { const on = q.get('freeze') === 'on'; if (!can(p, on ? 'freeze' : 'unfreeze')) return json(403, { code: 'AccessDenied' }); cfg.frozen = on; return empty(200); }
        if (req.method === 'PUT' && q.has('object-lock')) { if (!can(p, 'bucket-admin')) return json(403, { code: 'AccessDenied' }); const b = JSON.parse(req.body.toString()); cfg.defaultRetention = b.mode ? { mode: b.mode, days: b.days } : null; return empty(200); }
        return json(400, { code: 'BadRequest' });
      }
      if ((req.method === 'PUT' || req.method === 'DELETE') && cfg.frozen && !can(p, 'bypass-freeze')) return json(403, { code: 'AccessDenied', reason: 'FROZEN' });
      if (req.method === 'PUT') {
        if (q.has('legal-hold')) { if (!can(p, 'legal-hold')) return json(403, { code: 'AccessDenied' }); const v = q.has('versionId') ? store.get(key)?.find((x) => x.versionId === q.get('versionId')) : current(key); if (!v) return json(404, { code: 'NoSuchKey' }); v.legalHold = req.headers['x-amz-object-lock-legal-hold'] === 'ON'; return empty(200); }
        if (q.has('retention')) { if (!can(p, 'retention')) return json(403, { code: 'AccessDenied' }); const v = q.has('versionId') ? store.get(key)?.find((x) => x.versionId === q.get('versionId')) : current(key); if (!v) return json(404, { code: 'NoSuchKey' }); const until = Date.parse(req.headers['x-amz-object-lock-retain-until-date']); if (v.retention && until < v.retention.until && locked(v)) return json(403, { code: 'AccessDenied', reason: 'retention can only be extended' }); v.retention = { mode: req.headers['x-amz-object-lock-mode'], until }; return empty(200); }
        if (!can(p, 'put')) return json(403, { code: 'AccessDenied' });
        const body = Buffer.from(req.body ?? []), digest = sha(body), claim = req.headers['x-amz-content-sha256'];
        if (claim && claim !== digest) return json(400, { code: 'BadDigest' });
        const cur = current(key);
        if (req.headers['if-none-match'] === '*' && cur && cur.bytes !== null) return json(412, { code: 'PreconditionFailed' });
        if (req.headers['if-match'] && (!cur || cur.bytes === null || cur.sha !== req.headers['if-match'])) return json(412, { code: 'PreconditionFailed' });
        const v = { versionId: `v${++vseq}`, bytes: body, sha: digest, created: now(), retention: parseRet(req), legalHold: req.headers['x-amz-object-lock-legal-hold'] === 'ON' };
        if (!store.has(key)) store.set(key, []); store.get(key).push(v);
        return empty(200, { etag: digest, 'x-amz-version-id': v.versionId });
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (!can(p, 'get')) return json(403, { code: 'AccessDenied' });
        const vs = store.get(key); const v = q.has('versionId') ? vs?.find((x) => x.versionId === q.get('versionId')) : vs?.[vs.length - 1];
        if (!v) return json(404, { code: 'NoSuchKey' });
        if (v.bytes === null) return json(404, { code: 'NoSuchKey' }, { 'x-amz-delete-marker': 'true', 'x-amz-version-id': v.versionId });
        const h = { etag: v.sha, 'x-amz-version-id': v.versionId, 'content-length': v.bytes.length, 'x-amz-object-lock-mode': v.retention?.mode ?? '', 'x-amz-object-lock-retain-until-date': v.retention ? new Date(v.retention.until).toISOString() : '', 'x-amz-object-lock-legal-hold': v.legalHold ? 'ON' : 'OFF' };
        return req.method === 'HEAD' ? empty(200, h) : { status: 200, headers: H(h), body: Buffer.from(v.bytes) };
      }
      if (req.method === 'DELETE') {
        if (!can(p, 'delete')) return json(403, { code: 'AccessDenied' });
        if (!q.has('versionId')) { // soft delete: delete marker, data versions untouched
          if (!store.has(key)) return empty(204);
          const m = { versionId: `v${++vseq}`, bytes: null, sha: null, created: now(), retention: null, legalHold: false }; store.get(key).push(m); return empty(204, { 'x-amz-delete-marker': 'true', 'x-amz-version-id': m.versionId });
        }
        const vs = store.get(key), i = vs ? vs.findIndex((x) => x.versionId === q.get('versionId')) : -1; if (i < 0) return json(404, { code: 'NoSuchVersion' });
        if (!can(p, 'delete-version')) return json(403, { code: 'AccessDenied', reason: 'delete-version permission' });
        if (cfg.mfaDelete) { const m = (req.headers['x-amz-mfa'] ?? '').split(' '); if (m[0] !== mfaSerial || m[1] !== mfaCode(mfaSecret, now())) return json(403, { code: 'AccessDenied', reason: 'MFA required' }); }
        const lk = locked(vs[i]);
        if (lk === 'RETENTION_GOVERNANCE' && req.headers['x-amz-bypass-governance-retention'] === 'true' && can(p, 'bypass-governance')) { /* allowed */ }
        else if (lk) return json(403, { code: 'AccessDenied', reason: lk });
        vs.splice(i, 1); if (!vs.length) store.delete(key); return empty(204);
      }
      return json(405, { code: 'MethodNotAllowed' });
    } catch (e) { return json(500, { code: 'InternalError', reason: String(e.message).slice(0, 60) }); }
  }
  return {
    handle, cfg, log,
    /** Test-only raw views (what the "storage operator" can see). */
    rawKeys: () => [...store.keys()].sort(), rawVersions: (k) => (store.get(k) ?? []).map((v) => ({ ...v })), rawBytes: () => [...store.values()].flat().filter((v) => v.bytes).map((v) => v.bytes),
    mfaNow: () => mfaCode(mfaSecret, now()), mfaSerial,
  };
}

/** Memory transport: calls the fake handler directly. */
export const memoryTransport = (fake, principal) => ({ request: async (r) => fake.handle({ ...r, headers: { 'x-principal': principal, ...Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])) } }) });
