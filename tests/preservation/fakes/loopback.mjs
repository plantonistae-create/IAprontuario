// TEST SUPPORT ONLY (lives under tests/, never imported by preservation/): local loopback HTTP wrapper around a pure fake handler.
// Binds 127.0.0.1 on an ephemeral port; the client transport only ever talks to 127.0.0.1 (any other host is refused by construction).
import http from 'node:http';

export async function startLoopback(handler) {
  const server = http.createServer((rq, rs) => {
    const chunks = []; rq.on('data', (c) => chunks.push(c));
    rq.on('end', async () => {
      try {
        const res = await handler({ method: rq.method, path: rq.url, headers: rq.headers, body: Buffer.concat(chunks) });
        rs.writeHead(res.status, res.headers); rs.end(rq.method === 'HEAD' ? undefined : res.body);
      } catch (e) { rs.writeHead(500); rs.end(String(e.message)); }
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const { address, port } = server.address();
  if (address !== '127.0.0.1') throw new Error('loopback only');
  return { port, close: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}

/** Client transport pinned to 127.0.0.1:<port>; extraHeaders carry the fake principal / bearer token. */
export const loopbackTransport = (port, extraHeaders = {}) => ({
  request: ({ method, path, headers = {}, body = null }) => new Promise((ok, fail) => {
    const rq = http.request({ host: '127.0.0.1', port, method, path, headers: { ...extraHeaders, ...headers, ...(body ? { 'content-length': body.length } : {}) }, agent: false }, (rs) => {
      const chunks = []; rs.on('data', (c) => chunks.push(c)); rs.on('end', () => ok({ status: rs.statusCode, headers: rs.headers, body: Buffer.concat(chunks) }));
    });
    rq.on('error', fail); if (body) rq.write(body); rq.end();
  }),
});
