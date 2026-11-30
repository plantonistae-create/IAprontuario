import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MemoryProvider, FsProvider, FaultyProvider, issueDeleteGuard } from '../../preservation/providers.mjs';
import { FakeClock, Rng, sha256 } from '../../preservation/util.mjs';

const mk = () => { const d = mkdtempSync(join(tmpdir(), 'nexa-prov-')); return { d, fs: new FsProvider('fs', d), done: () => rmSync(d, { recursive: true, force: true }) }; };

for (const kind of ['memory', 'fs']) {
  test(`${kind} provider: put/get/head/list contract and idempotency`, async () => {
    const t = mk(), p = kind === 'memory' ? new MemoryProvider('m') : t.fs;
    const r1 = await p.put('c/h/00000001', Buffer.from('abc'));
    assert.equal(r1.sha256, sha256('abc'));
    assert.equal((await p.put('c/h/00000001', Buffer.from('abc'))).existed, true, 'same bytes = idempotent');
    await assert.rejects(p.put('c/h/00000001', Buffer.from('abd')), { code: 'EXISTS_DIFFERENT' });
    await p.put('c/h/00000001', Buffer.from('abd'), { overwrite: true });
    assert.equal((await p.get('c/h/00000001')).toString(), 'abd');
    assert.deepEqual(await p.head('c/h/00000001'), { size: 3, sha256: sha256('abd') });
    assert.equal(await p.get('c/h/nope'), null); assert.equal(await p.head('c/h/nope'), null);
    await p.put('c/h/00000002', Buffer.from('x')); await p.put('m/h/00000000', Buffer.from('y'));
    assert.deepEqual(await p.list('c/h/'), ['c/h/00000001', 'c/h/00000002']);
    t.done();
  });
  test(`${kind} provider: rejects path traversal and bad keys`, async () => {
    const t = mk(), p = kind === 'memory' ? new MemoryProvider('m') : t.fs;
    for (const k of ['../x', '/abs', 'a/../b', 'a b', '', 'a\u0000b']) await assert.rejects(p.put(k, Buffer.from('x')), { code: 'BAD_KEY' }, k);
    t.done();
  });
  test(`${kind} provider: delete is guarded (forged guards refused)`, async () => {
    const t = mk(), p = kind === 'memory' ? new MemoryProvider('m') : t.fs; await p.put('c/h/1', Buffer.from('x'));
    for (const g of [undefined, null, {}, { kind: 'deletion-authorization' }, Object.freeze({ kind: 'deletion-authorization', tombstoneId: 't' })]) await assert.rejects(p.delete('c/h/1', g), { code: 'DELETE_NOT_AUTHORIZED' });
    assert.ok(await p.head('c/h/1'));
    assert.equal(await p.delete('c/h/1', issueDeleteGuard({ tombstoneId: 't' })), true);
    assert.equal(await p.head('c/h/1'), null);
    t.done();
  });
}

const faulty = (opts, seed = 's') => { const clock = new FakeClock(1000), inner = new MemoryProvider('f'); return { clock, inner, f: new FaultyProvider(inner, { clock, rng: new Rng(seed), ...opts }) }; };

test('faulty: outage windows follow the injected clock and recover', async () => {
  const { clock, f } = faulty({ outages: [{ from: 2000, to: 3000 }] });
  await f.put('k', Buffer.from('v')); clock.advance(1500);
  await assert.rejects(f.get('k'), { code: 'PROVIDER_UNAVAILABLE' }); await assert.rejects(f.put('k2', Buffer.from('v')), { code: 'PROVIDER_UNAVAILABLE' });
  clock.advance(1000); assert.equal((await f.get('k')).toString(), 'v');
});
test('faulty: latency advances only the fake clock', async () => {
  const { clock, f } = faulty({ latencyMs: [10, 10] }); const t0 = clock.now(); await f.put('k', Buffer.from('v')); await f.get('k');
  assert.ok(clock.now() - t0 >= 20);
});
test('faulty: partial write stores truncated bytes and throws; retry with overwrite heals', async () => {
  const { inner, f } = faulty({ pPartialWrite: 1 });
  await assert.rejects(f.put('k', Buffer.from('0123456789')), { code: 'PARTIAL_WRITE' });
  assert.equal((await inner.get('k')).length, 5);
  f.pPartialWrite = 0; await assert.rejects(f.put('k', Buffer.from('0123456789')), { code: 'EXISTS_DIFFERENT' });
  await f.put('k', Buffer.from('0123456789'), { overwrite: true }); assert.equal((await f.get('k')).toString(), '0123456789');
});
test('faulty: corrupt reads damage returned bytes only, not the stored copy', async () => {
  const { inner, f } = faulty({ pCorruptRead: 1 }); await f.put('k', Buffer.from('payload'));
  const got = await f.get('k'); assert.notEqual(sha256(got), sha256('payload')); assert.equal((await inner.get('k')).toString(), 'payload');
});
test('faulty: corruptOnWrite persists damaged bytes while claiming success', async () => {
  const { inner, f } = faulty({ corruptOnWrite: true }); await f.put('k', Buffer.from('payload'));
  assert.notEqual((await inner.get('k')).toString(), 'payload');
});
test('faulty: rate limiting is seeded and reproducible', async () => {
  const run = async () => { const { f } = faulty({ pRateLimit: 0.5 }, 'same'); const out = []; for (let i = 0; i < 30; i++) { try { await f.head('k'); out.push(0); } catch (e) { out.push(e.code === 'RATE_LIMITED' ? 1 : 9); } } return out.join(''); };
  const a = await run(); assert.equal(a, await run()); assert.ok(a.includes('1') && a.includes('0'));
});
test('faulty: eventual consistency hides new keys until the delay passes (get/head/list), put stays idempotent', async () => {
  const { clock, f } = faulty({ consistencyDelayMs: 500 });
  await f.put('k', Buffer.from('v'));
  assert.equal(await f.get('k'), null); assert.equal(await f.head('k'), null); assert.deepEqual(await f.list(''), []);
  assert.equal((await f.put('k', Buffer.from('v'))).existed, true);
  clock.advance(501); assert.equal((await f.get('k')).toString(), 'v'); assert.deepEqual(await f.list(''), ['k']);
});
test('faulty: forced down toggle', async () => {
  const { f } = faulty({}); f.setDown(true); await assert.rejects(f.list(''), { code: 'PROVIDER_UNAVAILABLE' }); f.setDown(false); assert.deepEqual(await f.list(''), []);
});
