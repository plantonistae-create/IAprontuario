// Pure in-process fake of a SUPABASE-STORAGE-LIKE API (emulated from documented behaviour, NOT verified against the real service).
// Deliberately different from the S3-like primary: no versioning, no object lock, no native sha256, folder-wise (non-recursive) listing with
// offset pagination, upsert via header, role-based policy (an insert-only "client" role cannot upsert or delete; a "service" role can do anything),
// missing objects reported as HTTP 400 with a JSON body carrying statusCode "404" (quirk the adapter must tolerate). No network.
import { createHash } from 'node:crypto';
const J = (status, obj) => ({ status, headers: { 'content-type': 'application/json' }, body: Buffer.from(JSON.stringify(obj)) });

export function createStorageFake({ now, bucket = 'bk', tokens = {}, fileSizeLimit = 50 * 1024 * 1024 } = {}) {
  const objs = new Map(); // path -> {bytes, created, updated, id}
  let id = 0; const log = [];
  const role = (req) => tokens[(req.headers.authorization ?? '').replace(/^Bearer /, '')] ?? null;
  const notFound = () => J(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
  function handle(req) {
    const r = role(req); const url = new URL(req.path, 'file:///'); const parts = url.pathname.split('/').filter(Boolean); log.push({ m: req.method, p: req.path, role: r });
    if (!r) return J(401, { statusCode: '401', error: 'Unauthorized' });
    const [, a, b] = parts; // /object/<bucket>/<path...> | /object/info/<bucket>/<path...> | /object/list/<bucket>
    if (parts[0] !== 'object') return J(404, { error: 'no route' });
    const op = ['list', 'info'].includes(a) ? a : null, bk = op ? b : a, rest = decodeURIComponent(parts.slice(op ? 3 : 2).join('/'));
    if (bk !== bucket) return J(404, { statusCode: '404', error: 'Bucket not found' });
    if (op === 'list' && req.method === 'POST') {
      if (!['client', 'service'].includes(r)) return J(403, { error: 'forbidden' });
      const body = JSON.parse(req.body.toString() || '{}'), prefix = (body.prefix ?? '').replace(/\/?$/, '/').replace(/^\/$/, ''), limit = body.limit ?? 100, offset = body.offset ?? 0, seen = new Map();
      for (const [p, o] of objs) if (p.startsWith(prefix)) { const rem = p.slice(prefix.length), seg = rem.split('/')[0]; if (rem.includes('/')) seen.set(seg, { name: seg, id: null }); else seen.set(seg, { name: seg, id: String(o.id), metadata: { size: o.bytes.length } }); }
      const all = [...seen.values()].sort((x, y) => (x.name < y.name ? -1 : 1)); return J(200, all.slice(offset, offset + limit));
    }
    if (op === 'info' && req.method === 'GET') { const o = objs.get(rest); if (!o) return notFound(); return J(200, { name: rest, id: String(o.id), size: o.bytes.length, eTag: createHash('md5').update(o.bytes).digest('hex') }); }
    if (op) return J(404, { error: 'no route' });
    if (req.method === 'POST') {
      if (!['client', 'service'].includes(r)) return J(403, { error: 'forbidden' });
      const bytes = Buffer.from(req.body ?? []); if (bytes.length > fileSizeLimit) return J(413, { statusCode: '413', error: 'Payload too large' });
      const upsert = req.headers['x-upsert'] === 'true', cur = objs.get(rest);
      if (cur && !upsert) return J(409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      if (cur && upsert && r !== 'service') return J(403, { statusCode: '403', error: 'new row violates row-level security policy (update)' });
      objs.set(rest, { bytes, created: now(), updated: now(), id: cur?.id ?? ++id }); return J(200, { Key: `${bucket}/${rest}`, Id: String(objs.get(rest).id) });
    }
    if (req.method === 'GET') { if (!['client', 'service'].includes(r)) return J(403, { error: 'forbidden' }); const o = objs.get(rest); return o ? { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(o.bytes.length) }, body: Buffer.from(o.bytes) } : notFound(); }
    if (req.method === 'DELETE') { if (r !== 'service') return J(403, { statusCode: '403', error: 'delete requires service role' }); const prefixes = JSON.parse(req.body.toString() || '{}').prefixes ?? []; const out = []; for (const p of prefixes) if (objs.delete(p)) out.push({ name: p }); return J(200, out); }
    return J(405, { error: 'method' });
  }
  return { handle, log, rawKeys: () => [...objs.keys()].sort(), rawBytes: () => [...objs.values()].map((o) => o.bytes), rawSet: (p, bytes) => objs.set(p, { bytes: Buffer.from(bytes), created: 0, updated: 0, id: ++id }) };
}
export const storageMemoryTransport = (fake, token) => ({ request: async (r) => fake.handle({ ...r, headers: { authorization: `Bearer ${token}`, ...Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])) } }) });
