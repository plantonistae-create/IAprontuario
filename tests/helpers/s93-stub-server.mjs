// Local stub emulating Supabase auth + PostgREST (with RLS) + process-consultation on 127.0.0.1. No external network.
import http from 'node:http';
import { randomUUID } from 'node:crypto';

export const MARK = { tokenA: 'FAKE_TOKEN_A_9f3c', tokenB: 'FAKE_TOKEN_B_7d21', pwA: 'FAKEPW_A_s3cret', pwB: 'FAKEPW_B_s3cret', emailA: 'fake.a@marker.invalid', emailB: 'fake.b@marker.invalid', anon: 'FAKE_ANON_KEY_11' };
const ORIGIN = 'https://plantonistae-create.github.io';

export async function startStub() {
  const users = {
    [MARK.emailA]: { pw: MARK.pwA, token: MARK.tokenA, id: randomUUID() },
    [MARK.emailB]: { pw: MARK.pwB, token: MARK.tokenB, id: randomUUID() },
  };
  const byToken = Object.fromEntries(Object.values(users).map((u) => [u.token, u.id]));
  const st = { rows: [], fnCalls: 0, fnHeaders: [], optionsSeen: 0, log: [], networkHits: 0, dropFirstPatch: false, fnFail: false, patchCount: 0 };
  const matchers = (qs) => {
    const ms = [];
    for (const [k, v] of qs) {
      if (['select', 'order', 'limit'].includes(k)) continue;
      if (v.startsWith('eq.')) ms.push((r) => String(r[k]) === v.slice(3));
      else if (v.startsWith('in.(')) { const set = v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')); ms.push((r) => set.includes(String(r[k]))); }
      else if (v.startsWith('like.')) { const p = v.slice(5); ms.push((r) => String(r[k]).startsWith(p.replace(/\*$/, ''))); }
    }
    return (r) => ms.every((m) => m(r));
  };
  const server = http.createServer(async (req, res) => {
    st.networkHits++;
    const u = new URL(req.url, 'http://127.0.0.1');
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const send = (code, body, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    const tok = (req.headers.authorization || '').replace('Bearer ', '');
    const uid = byToken[tok];
    if (u.pathname === '/functions/v1/process-consultation') {
      const cors = { 'Access-Control-Allow-Origin': ORIGIN, Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-nexa-encounter-id, x-nexa-capture-transcript', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store' };
      if (req.method === 'OPTIONS') { st.optionsSeen++; res.writeHead(204, cors); return res.end(); }
      if (!uid) return send(401, { error: 'Sessão inválida ou expirada.' }, cors);
      if (req.headers.origin !== ORIGIN) return send(403, { error: 'Origem não autorizada.' }, cors);
      st.fnCalls++; st.fnHeaders.push({ capture: req.headers['x-nexa-capture-transcript'], ctype: (req.headers['content-type'] || '').split(';')[0], bytes: raw.length });
      if (st.fnFail) return send(500, { error: 'boom' }, cors);
      const withT = req.headers['x-nexa-capture-transcript'] === '1';
      return send(200, { fields: { queixa_principal: 'cefaleia ficticia', hda: 'x' }, provider: 'openai', model: 'stub', ...(withT ? { transcript: 'transcricao ficticia de teste', transcript_source: 'server_transcription' } : {}) }, cors);
    }
    if (u.pathname === '/auth/v1/token') {
      const b = JSON.parse(raw.toString() || '{}'); const us = users[b.email];
      if (!us || us.pw !== b.password) return send(400, { error: 'invalid_grant' });
      return send(200, { access_token: us.token, refresh_token: 'FAKE_REFRESH_' + us.id.slice(0, 4), user: { id: us.id } });
    }
    if (u.pathname === '/rest/v1/consultation_history') {
      if (!uid) return send(401, { message: 'JWT' });
      const own = (r) => r.user_id === uid; // RLS
      const m = matchers(u.searchParams);
      const j = raw.length ? JSON.parse(raw.toString()) : null;
      if (req.method === 'GET') return send(200, st.rows.filter(own).filter(m));
      if (req.method === 'POST') {
        if (j.user_id !== uid) return send(403, { code: '42501' });
        if (st.rows.some((r) => r.id === j.id || r.encounter_id === j.encounter_id)) return send(409, { code: '23505' });
        const row = { ...j, sync_version: 0, updated_at: new Date().toISOString() }; st.rows.push(row);
        return send(201, row);
      }
      if (req.method === 'PATCH') {
        st.patchCount++;
        const hit = st.rows.filter(own).filter(m);
        hit.forEach((r) => { Object.assign(r, j, { user_id: r.user_id, sync_version: r.sync_version + 1, updated_at: new Date().toISOString() }); });
        if (st.dropFirstPatch && req.headers.prefer === 'return=minimal') { req.socket.destroy(); return; }
        return send(200, hit);
      }
      if (req.method === 'DELETE') { const hit = st.rows.filter(own).filter(m); st.rows = st.rows.filter((r) => !hit.includes(r)); return send(200, hit); }
    }
    send(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, st, users, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}
