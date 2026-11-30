// Parameterized provider contract. `factory()` -> {provider, cleanup?}. Every provider (fakes, adapters, wrappers) must satisfy the SAME behaviour.
// opts.immutable: provider refuses overwrite by design (ProtectedProvider); opts.hardDelete: delete removes the data (false for delete-marker stores).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '../../preservation/util.mjs';
import { issueDeleteGuard } from '../../preservation/providers.mjs';

export function runProviderContract(label, factory, opts = {}) {
  const t = (name, fn) => test(`contract[${label}]: ${name}`, async () => { const f = await factory(); try { await fn(f.provider, f); } finally { await f.cleanup?.(); } });
  const B = (s) => Buffer.from(s);

  t('put/get/head round trip; idempotent re-put; conflicting bytes refused', async (p) => {
    const r = await p.put('c/h/00000001', B('abc')); assert.equal(r.sha256, sha256('abc')); assert.equal(r.size, 3);
    assert.equal((await p.put('c/h/00000001', B('abc'))).existed, true);
    await assert.rejects(p.put('c/h/00000001', B('abd')), { code: 'EXISTS_DIFFERENT' });
    assert.equal((await p.get('c/h/00000001')).toString(), 'abc'); assert.deepEqual(await p.head('c/h/00000001'), { size: 3, sha256: sha256('abc') });
  });
  t('missing key: get/head are null, delete is false', async (p) => {
    assert.equal(await p.get('c/h/none'), null); assert.equal(await p.head('c/h/none'), null);
    assert.equal(await p.delete('c/h/none', issueDeleteGuard({ tombstoneId: 't' })), false);
  });
  t('overwrite semantics', async (p) => {
    await p.put('c/h/2', B('one'));
    if (opts.immutable) { await assert.rejects(p.put('c/h/2', B('two'), { overwrite: true }), { code: /IMMUTABLE_OVERWRITE_REFUSED|EXISTS_DIFFERENT/ }); assert.equal((await p.get('c/h/2')).toString(), 'one'); return; }
    await p.put('c/h/2', B('two'), { overwrite: true }); assert.equal((await p.get('c/h/2')).toString(), 'two');
  });
  t('binary-safe: every byte value and 1 MiB payload survive intact', async (p) => {
    const all = Buffer.from(Array.from({ length: 256 }, (_, i) => i)); await p.put('c/h/bin', all); assert.ok((await p.get('c/h/bin')).equals(all));
    const big = Buffer.alloc(1 << 20); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 0xff;
    const r = await p.put('c/h/big', big); assert.equal(r.size, big.length); assert.ok((await p.get('c/h/big')).equals(big)); assert.equal((await p.head('c/h/big')).sha256, sha256(big));
  });
  t('rejects path traversal and malformed keys', async (p) => { for (const k of ['../x', '/abs', 'a/../b', 'a b', '', 'a\u0000b']) await assert.rejects(p.put(k, B('x')), { code: 'BAD_KEY' }, JSON.stringify(k)); });
  t('rejects non-bytes', async (p) => { await assert.rejects(p.put('c/h/s', 'string'), { code: 'BAD_BYTES' }); });
  t('list: prefix filter, sorted, complete across pages and nested folders', async (p) => {
    const keys = []; for (let i = 0; i < 40; i++) keys.push(`c/hh/${String(i).padStart(8, '0')}`); for (let i = 0; i < 12; i++) keys.push(`m/hh/${String(i).padStart(8, '0')}`); keys.push('c/hz/00000000', 'x/deep/er/key');
    for (const k of keys) await p.put(k, B(k));
    assert.deepEqual(await p.list('c/hh/'), keys.filter((k) => k.startsWith('c/hh/')).sort());
    assert.deepEqual(await p.list('m/'), keys.filter((k) => k.startsWith('m/')).sort());
    assert.deepEqual(await p.list('x/'), ['x/deep/er/key']); assert.deepEqual(await p.list('zzz/'), []);
    assert.equal((await p.list('')).length, keys.length);
  });
  t('delete requires a retention-module guard; with one the object disappears from get/head/list', async (p) => {
    await p.put('c/h/d', B('x'));
    for (const g of [undefined, null, {}, { kind: 'deletion-authorization' }]) await assert.rejects(p.delete('c/h/d', g), { code: 'DELETE_NOT_AUTHORIZED' });
    assert.ok(await p.head('c/h/d'));
    assert.equal(await p.delete('c/h/d', issueDeleteGuard({ tombstoneId: 't' })), true);
    assert.equal(await p.get('c/h/d'), null); assert.equal(await p.head('c/h/d'), null); assert.ok(!(await p.list('c/h/')).includes('c/h/d'));
  });
  t('concurrency: identical concurrent puts all succeed; conflicting puts leave exactly one winner', async (p) => {
    const same = await Promise.all(Array.from({ length: 8 }, () => p.put('c/h/same', B('same')))); assert.equal(same.length, 8);
    const res = await Promise.allSettled(Array.from({ length: 6 }, (_, i) => p.put('c/h/race', B(`v${i}`))));
    assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1, 'exactly one writer wins');
    for (const r of res.filter((x) => x.status === 'rejected')) assert.equal(r.reason.code, 'EXISTS_DIFFERENT');
    const winner = (await p.get('c/h/race')).toString(); assert.match(winner, /^v\d$/);
  });
}
