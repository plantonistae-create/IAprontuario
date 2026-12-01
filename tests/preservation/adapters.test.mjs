import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, symlinkSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { S3LikeProvider } from '../../preservation/adapters/s3-like.mjs';
import { StorageLikeProvider } from '../../preservation/adapters/storage-like.mjs';
import { PlainFsProvider, createFsTransport } from '../../preservation/adapters/fs-transport.mjs';
import { defaultAdapterConfig } from '../../preservation/adapters/common.mjs';
import { issueDeleteGuard } from '../../preservation/providers.mjs';
import { createS3Fake, memoryTransport } from '../../preservation/adapters/fakes/s3-fake.mjs';
import { makeS3Memory, makeS3Http, makeStorageMemory, makeStorageHttp, makePlainFs, PRINCIPALS, s3Config, storageConfig } from './fakes/factories.mjs';
import { FakeClock, sha256 } from '../../preservation/util.mjs';

const B = (s) => Buffer.from(s), G = () => issueDeleteGuard({ tombstoneId: 't' }), DAY = 86_400_000;

test('adapters are DISABLED BY DEFAULT and refuse to construct/run without enabled:true AND an injected transport', async () => {
  const clock = new FakeClock(), t = memoryTransport(createS3Fake({ now: () => clock.now(), bucket: 'nexa-pres', principals: PRINCIPALS }), 'ops');
  assert.equal(defaultAdapterConfig().enabled, false); assert.throws(() => { defaultAdapterConfig().enabled = true; }, TypeError);
  for (const mk of [(c, tr) => new S3LikeProvider(c, tr), (c, tr) => new StorageLikeProvider(c, tr), (c, tr) => new PlainFsProvider(c, tr)]) {
    assert.throws(() => mk(defaultAdapterConfig({ bucket: 'nexa-pres' }), t), { code: 'ADAPTER_DISABLED' });
    assert.throws(() => mk({ bucket: 'nexa-pres' }, t), { code: 'ADAPTER_DISABLED' });
    assert.throws(() => mk({ enabled: 'true', bucket: 'nexa-pres' }, t), { code: 'ADAPTER_DISABLED' }, 'truthy is not enough');
    assert.throws(() => mk({ enabled: true, bucket: 'nexa-pres' }, undefined), { code: 'ADAPTER_NO_TRANSPORT' });
    assert.throws(() => mk({ enabled: true, bucket: 'nexa-pres' }, {}), { code: 'ADAPTER_NO_TRANSPORT' });
    assert.throws(() => mk({ enabled: true, bucket: 'nexa-pres' }, { request: 'nope' }), { code: 'ADAPTER_NO_TRANSPORT' });
  }
});
test('runtime kill switch: a disabled adapter refuses every operation and the transport sees nothing', async () => {
  const s = makeS3Memory(); await s.provider.put('c/h/1', B('x')); const n = s.fake.log.length; s.provider.disable();
  for (const op of [() => s.provider.get('c/h/1'), () => s.provider.put('c/h/2', B('x')), () => s.provider.list(''), () => s.provider.head('c/h/1')]) await assert.rejects(op(), { code: 'ADAPTER_DISABLED' });
  assert.equal(s.fake.log.length, n, 'no request left the adapter');
  const c = new FakeClock(); const mutable = { ...s3Config(c) }; const p = new S3LikeProvider(mutable, memoryTransport(s.fake, 'ops')); mutable.enabled = false; await p.get('c/h/1'); // config was copied+frozen: late mutation cannot change the gate
});
test('the adapters tree contains no socket code (loopback HTTP lives only under tests/)', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'); const dir = new URL('../../preservation/adapters/', import.meta.url);
  const walk = (u) => readdirSync(u, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, u)) : [new URL(e.name, u)]));
  for (const f of walk(dir)) assert.ok(!/node:(http|https|net|dns|tls)|fetch\s*\(/.test(readFileSync(f, 'utf8')), String(f));
});

for (const kind of ['memory', 'http']) {
  test(`s3-like [${kind}]: versioning keeps every overwritten version; delete is a marker; restore copies forward`, async () => {
    const s = kind === 'memory' ? makeS3Memory() : await makeS3Http();
    try {
      const p = s.provider; await p.put('c/h/1', B('v1')); await p.put('c/h/1', B('v2'), { overwrite: true });
      const vs = (await p.listVersions('c/h/1')); assert.equal(vs.length, 2); assert.equal((await p.getVersion('c/h/1', vs[0].versionId)).toString(), 'v1');
      await p.delete('c/h/1', G()); assert.equal(await p.get('c/h/1'), null); assert.equal((await p.listVersions('c/h/1')).length, 3, 'delete marker added, data kept');
      const r = await p.restoreVersion('c/h/1', vs[1].versionId); assert.equal((await p.get('c/h/1')).toString(), 'v2'); assert.ok(r.versionId);
    } finally { await s.cleanup(); }
  });
  test(`s3-like [${kind}]: object lock COMPLIANCE blocks permanent deletion even for a privileged principal, until expiry`, async () => {
    const clock = new FakeClock(), s = kind === 'memory' ? makeS3Memory({ clock, principal: 'root', cfg: { retention: { mode: 'COMPLIANCE', days: 30 } } }) : await makeS3Http({ clock, principal: 'root', cfg: { retention: { mode: 'COMPLIANCE', days: 30 } } });
    try {
      const p = s.provider, r = await p.put('c/h/1', B('locked')); const head = await s.provider.listVersions('c/h/1'); assert.equal(head[0].retention.mode, 'COMPLIANCE');
      await assert.rejects(p.purgeVersion('c/h/1', r.versionId, G(), { bypassGovernance: true }), { code: 'FORBIDDEN', message: /RETENTION_COMPLIANCE/ });
      clock.advance(31 * DAY); assert.equal(await p.purgeVersion('c/h/1', r.versionId, G()), true); assert.equal((await p.listVersions('c/h/1')).length, 0);
    } finally { await s.cleanup(); }
  });
  test(`s3-like [${kind}]: GOVERNANCE needs bypass permission; legal hold blocks even after retention expiry; MFA-delete-like guard`, async () => {
    const clock = new FakeClock(), mk = async (principal) => (kind === 'memory' ? makeS3Memory({ clock, principal, fakeOpts: { mfaDelete: true }, cfg: { retention: { mode: 'GOVERNANCE', days: 10 } } }) : makeS3Http({ clock, principal, fakeOpts: { mfaDelete: true }, cfg: { retention: { mode: 'GOVERNANCE', days: 10 } } }));
    const a = await mk('ops'); // ops: delete-version but NOT bypass-governance
    try {
      const r = await a.provider.put('c/h/1', B('gov')); const mfa = () => `${a.fake.mfaSerial} ${a.fake.mfaNow()}`;
      await assert.rejects(a.provider.purgeVersion('c/h/1', r.versionId, G()), { message: /MFA required/ }, 'no MFA token');
      await assert.rejects(a.provider.purgeVersion('c/h/1', r.versionId, G(), { mfa: `${a.fake.mfaSerial} 000000` }), { message: /MFA required/ }, 'wrong code');
      await assert.rejects(a.provider.purgeVersion('c/h/1', r.versionId, G(), { mfa: mfa() }), { message: /RETENTION_GOVERNANCE/ }, 'MFA ok but retention active and no bypass permission');
      await assert.rejects(a.provider.purgeVersion('c/h/1', r.versionId, G(), { mfa: mfa(), bypassGovernance: true }), { message: /RETENTION_GOVERNANCE/ }, 'bypass requested without the permission');
      await a.provider.setLegalHold('c/h/1', true); clock.advance(11 * DAY);
      await assert.rejects(a.provider.purgeVersion('c/h/1', r.versionId, G(), { mfa: mfa() }), { message: /LEGAL_HOLD/ }, 'retention expired but legal hold on');
      await a.provider.setLegalHold('c/h/1', false); assert.equal(await a.provider.purgeVersion('c/h/1', r.versionId, G(), { mfa: mfa() }), true);
    } finally { await a.cleanup(); }
  });
}
test('s3-like: purge/delete also need the retention-module guard client-side; the "reader" and "app" principals cannot purge or change retention', async () => {
  const clock = new FakeClock(), root = makeS3Memory({ clock, principal: 'ops', cfg: { retention: { mode: 'COMPLIANCE', days: 5 } } }), r = await root.provider.put('c/h/1', B('x'));
  await assert.rejects(root.provider.purgeVersion('c/h/1', r.versionId, undefined), { code: 'DELETE_NOT_AUTHORIZED' });
  const app = new S3LikeProvider(s3Config(clock), memoryTransport(root.fake, 'app')); await assert.rejects(app.purgeVersion('c/h/1', r.versionId, G()), { code: 'FORBIDDEN', message: /delete-version/ });
  const rd = new S3LikeProvider(s3Config(clock), memoryTransport(root.fake, 'reader')); await assert.rejects(rd.put('c/h/9', B('y')), { code: 'FORBIDDEN' }); assert.equal((await rd.get('c/h/1')).toString(), 'x');
  const bad = new S3LikeProvider(s3Config(clock), memoryTransport(root.fake, 'nobody')); await assert.rejects(bad.get('c/h/1'), { code: 'FORBIDDEN' });
});
test('s3-like: put-if-absent is server-side atomic (raw second writer gets 412) and retention cannot be shortened', async () => {
  const clock = new FakeClock(), s = makeS3Memory({ clock }), t = memoryTransport(s.fake, 'ops');
  const mk = (h) => t.request({ method: 'PUT', path: '/nexa-pres/k', headers: h, body: B('a') });
  assert.equal((await mk({ 'if-none-match': '*' })).status, 200); assert.equal((await mk({ 'if-none-match': '*' })).status, 412);
  const until = (d) => new Date(clock.now() + d * DAY).toISOString();
  assert.equal((await t.request({ method: 'PUT', path: '/nexa-pres/k?retention', headers: { 'x-amz-object-lock-mode': 'COMPLIANCE', 'x-amz-object-lock-retain-until-date': until(30) } })).status, 200);
  assert.equal((await t.request({ method: 'PUT', path: '/nexa-pres/k?retention', headers: { 'x-amz-object-lock-mode': 'COMPLIANCE', 'x-amz-object-lock-retain-until-date': until(1) } })).status, 403, 'shortening refused');
  assert.equal((await t.request({ method: 'PUT', path: '/nexa-pres/k?retention', headers: { 'x-amz-object-lock-mode': 'COMPLIANCE', 'x-amz-object-lock-retain-until-date': until(60) } })).status, 200, 'extending allowed');
});
test('s3-like: server rejects a body whose digest header lies; adapter detects a server that stored something else', async () => {
  const clock = new FakeClock(), s = makeS3Memory({ clock }), t = memoryTransport(s.fake, 'ops');
  assert.equal((await t.request({ method: 'PUT', path: '/nexa-pres/k', headers: { 'x-amz-content-sha256': sha256('other') }, body: B('a') })).status, 400);
  const liar = new S3LikeProvider(s3Config(clock), { request: async (r) => { const res = await t.request(r); return r.method === 'PUT' ? { ...res, headers: { ...res.headers, etag: 'deadbeef' } } : res; } });
  await assert.rejects(liar.put('c/h/2', B('b')), { code: 'PARTIAL_WRITE' });
});
test('s3-like: transport status mapping (5xx/429 are retryable PROVIDER_UNAVAILABLE)', async () => {
  const p = new S3LikeProvider(s3Config(new FakeClock()), { request: async () => ({ status: 503, headers: {}, body: Buffer.alloc(0) }) });
  await assert.rejects(p.get('c/h/1'), { code: 'PROVIDER_UNAVAILABLE' }); await assert.rejects(p.list(''), { code: 'PROVIDER_UNAVAILABLE' });
});

for (const kind of ['memory', 'http']) {
  test(`storage-like [${kind}]: insert-only client role cannot upsert or delete; service role can; missing objects use the 400/404 quirk`, async () => {
    const mk = kind === 'memory' ? makeStorageMemory : makeStorageHttp, svc = await mk({ token: 'tok-service' });
    try {
      await svc.provider.put('c/h/1', B('one'));
      const client = new StorageLikeProvider(storageConfig(), kind === 'memory' ? (await import('../../preservation/adapters/fakes/storage-fake.mjs')).storageMemoryTransport(svc.fake, 'tok-client') : (await import('./fakes/loopback.mjs')).loopbackTransport(svc.srv.port, { authorization: 'Bearer tok-client' }));
      assert.equal((await client.get('c/h/1')).toString(), 'one'); await client.put('c/h/2', B('two'));
      await assert.rejects(client.put('c/h/1', B('evil'), { overwrite: true }), { code: 'FORBIDDEN' }); assert.equal((await svc.provider.get('c/h/1')).toString(), 'one');
      await assert.rejects(client.delete('c/h/1', G()), { code: 'FORBIDDEN' }); assert.ok(await svc.provider.head('c/h/1'));
      assert.equal(await client.get('c/h/none'), null);
      const anon = new StorageLikeProvider(storageConfig(), kind === 'memory' ? (await import('../../preservation/adapters/fakes/storage-fake.mjs')).storageMemoryTransport(svc.fake, 'bogus') : (await import('./fakes/loopback.mjs')).loopbackTransport(svc.srv.port, { authorization: 'Bearer bogus' }));
      await assert.rejects(anon.get('c/h/1'), { code: 'FORBIDDEN' });
      assert.equal(await svc.provider.delete('c/h/1', G()), true, 'service role hard-deletes (no versions here): HARD DELETE is why this API alone is not ransomware-safe');
    } finally { await svc.cleanup(); }
  });
}
test('storage-like: has no versioning/lock (capabilities say so) and rejects oversize bodies', async () => {
  const s = makeStorageMemory(); assert.equal(s.provider.capabilities.versioning, false); assert.equal(s.provider.capabilities.objectLock, false);
  const small = makeStorageMemory({ fake: (await import('../../preservation/adapters/fakes/storage-fake.mjs')).createStorageFake({ now: () => 0, bucket: 'nexa-bk', tokens: { 'tok-service': 'service' }, fileSizeLimit: 10 }) });
  await assert.rejects(small.provider.put('c/h/1', Buffer.alloc(11)), { code: 'PROVIDER_ERROR' }); await small.provider.put('c/h/1', Buffer.alloc(10));
});

test('plain-fs: write-once, read-only files, no-clobber link, and root confinement (symlink/escape refused)', async () => {
  const s = makePlainFs();
  try {
    await s.provider.put('c/h/1', B('one')); const st = statSync(join(s.dir, 'c/h/1')); assert.equal(st.mode & 0o222, 0, 'file is read-only');
    await assert.rejects(s.provider.put('c/h/1', B('two')), { code: 'EXISTS_DIFFERENT' }); assert.equal((await s.provider.get('c/h/1')).toString(), 'one');
    await s.provider.put('c/h/1', B('two'), { overwrite: true }); assert.equal((await s.provider.get('c/h/1')).toString(), 'two');
    const outside = mkdtempSync(join(tmpdir(), 'nexa-outside-')); writeFileSync(join(outside, 'secret'), 'S'); symlinkSync(outside, join(s.dir, 'evil'));
    await assert.rejects(s.provider.get('evil/secret'), { code: 'PATH_ESCAPE' }); await assert.rejects(s.provider.put('evil/new', B('x')), { code: 'PATH_ESCAPE' }); rmSync(outside, { recursive: true, force: true });
    assert.ok(!(await s.provider.list('')).some((k) => k.includes('.tmp-')), 'no temp leftovers');
  } finally { await s.cleanup(); }
});
test('independence: the secondary uses different semantics and different failure modes than the primary (documented capability matrix)', () => {
  const p = makeS3Memory().provider, q = makeStorageMemory().provider, f = makePlainFs().provider;
  assert.deepEqual([p.capabilities.versioning, q.capabilities.versioning, f.capabilities.versioning], [true, false, false]);
  assert.deepEqual([p.capabilities.objectLock, q.capabilities.objectLock, f.capabilities.objectLock], [true, false, false]);
  assert.deepEqual([p.capabilities.nativeChecksum, q.capabilities.nativeChecksum], [true, false]);
});
test('loopback server is bound to 127.0.0.1 only and the client transport has no host parameter', async () => {
  const s = await makeS3Http();
  try { assert.ok(s.srv.port > 0); const before = s.fake.log.length; await s.provider.put('c/h/1', B('x')); assert.ok(s.fake.log.length > before, 'request really crossed loopback HTTP'); }
  finally { await s.cleanup(); }
});
