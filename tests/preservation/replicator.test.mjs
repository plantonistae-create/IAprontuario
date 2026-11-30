import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createWorld } from '../../preservation/sim/world.mjs';
import { Replicator, chunkKey } from '../../preservation/replicator.mjs';
import { MemoryProvider, FaultyProvider } from '../../preservation/providers.mjs';
import { ManifestSigner } from '../../preservation/manifest.mjs';
import { FakeClock, Rng, sha256 } from '../../preservation/util.mjs';

const range = (n) => Array.from({ length: n }, (_, i) => i);
async function setup(o) { const w = await createWorld(o), s = await w.openSession(1); return { w, s }; }

test('happy path: local + both remotes, readback verified, statuses and quorum levels', async () => {
  const { w, s } = await setup({ seed: 't1' });
  for (const q of range(5)) await w.add(s, q);
  assert.equal(s.replicator.summary().pending, 5, 'local-durable alone is NOT preserved');
  await s.session.seal(5); assert.ok((await s.replicator.drain()).done);
  assert.equal(s.replicator.summary().redundant, 5); assert.equal(w.violations.length, 0);
  assert.ok(w.confirmEvents.every((e) => e.localVerified && e.remotes.length >= 1));
});
test('quorum policy is configurable: preservedMinRemotes=2 means one remote is not enough', async () => {
  const w = await createWorld({ seed: 't2' }), s = w.createSession(1); s.makeReplicator = ((orig) => () => { const r = orig(); r.policy.preservedMinRemotes = 2; return r; })(s.makeReplicator); w.reopen(s); await s.ready();
  w.B.setDown(true); for (const q of range(3)) { await w.add(s, q); await s.replicator.step(); }
  assert.equal(s.replicator.summary().preserved, 0); assert.equal(s.replicator.summary().pending, 3);
  w.B.setDown(false); w.clock.advance(120_000); await s.session.seal(3); await s.replicator.drain(); assert.equal(s.replicator.summary().redundant, 3);
});
test('READBACK is mandatory: a provider that acks writes but returns nothing (or garbage) never confirms', async () => {
  const w = await createWorld({ seed: 't3' }), s = await w.openSession(1), real = w.A.get.bind(w.A);
  w.A.get = async () => null; // black hole
  for (const q of range(3)) await w.add(s, q); for (let i = 0; i < 5; i++) { await s.replicator.step(); w.clock.advance(60_000); }
  assert.ok(!w.confirmEvents.some((e) => e.remotes.includes('primary')), 'never confirmed on the lying primary');
  assert.ok(s.replicator.counters.readbackMismatch >= 1);
  assert.equal(s.replicator.summary().redundant, 0);
  w.A.get = async (k) => { const b = Buffer.from(await real(k)); b[b.length - 1] ^= 1; return b; }; // garbage
  for (let i = 0; i < 3; i++) { await s.replicator.step(); w.clock.advance(60_000); } assert.ok(!w.confirmEvents.some((e) => e.remotes.includes('primary')));
  w.A.get = real; await s.session.seal(3); assert.ok((await s.replicator.drain()).done); assert.equal(s.replicator.summary().redundant, 3);
});
test('exponential backoff is deterministic: 500,1000,2000,... capped, using only the injected clock', async () => {
  const clock = new FakeClock(), inner = new MemoryProvider('x'), A = new FaultyProvider(inner, { clock, rng: new Rng('a') }), B = new MemoryProvider('b'); A.setDown(true);
  const rep = new Replicator({ handle: 'hh', local: new MemoryProvider('l'), remotes: { primary: A, secondary: B }, signer: new ManifestSigner(), clock, rng: new Rng('r'), backoff: { baseMs: 500, capMs: 4000, jitter: 0 } });
  await rep.begin({ pub: 'x', keyring: [], ctx_enc: '' });
  const gaps = []; for (let i = 0; i < 6; i++) { const t = clock.now(); await rep.step(); gaps.push(rep.rb.primary.nextAt - t); clock.advance(rep.rb.primary.nextAt - clock.now()); }
  assert.deepEqual(gaps, [500, 1000, 2000, 4000, 4000, 4000]);
  await rep.step(); assert.equal(rep.counters.retries, 7); const t = clock.now(); await rep.step(); await rep.step();
  assert.equal(rep.counters.retries, 7, 'no attempt while still inside the backoff window'); assert.equal(clock.now(), t);
});
test('a failed attempt never double-writes: retries are idempotent (exact object counts)', async () => {
  const { w, s } = await setup({ seed: 't5', faultsA: { pPartialWrite: 0.4, pRateLimit: 0.2 }, faultsB: { pPartialWrite: 0.4, pCorruptRead: 0.2 } });
  for (const q of range(20)) { await w.add(s, q); await s.replicator.step(); } await s.session.seal(20); assert.ok((await s.replicator.drain({ maxMs: 7_200_000 })).done);
  assert.equal((await w.raw.a.list('c/')).length, 20); assert.equal((await w.raw.a.list('m/')).length, 22); assert.equal((await w.raw.b.list('c/')).length, 20); assert.equal((await w.raw.b.list('m/')).length, 22);
  assert.ok(w.A.faults.partial + w.B.faults.partial > 0 && s.replicator.counters.overwrites > 0, 'partial-write leftovers were healed via overwrite');
});
test('journal survives crash: re-instantiation resumes with identical state, torn tail ignored, mid-file corruption refused', async () => {
  const { w, s } = await setup({ seed: 't6' });
  for (const q of range(6)) { await w.add(s, q); if (q % 2) await s.replicator.step(); }
  const before = JSON.stringify(s.replicator.summary());
  appendFileSync(s.journalPath, '{"t":"cv","r":"prim');
  await w.restart(s); assert.equal(JSON.stringify(s.replicator.summary()), before); assert.equal(s.replicator.counters.tornJournalLines, 1);
  assert.ok(!readFileSync(s.journalPath, 'utf8').includes('"prim\n'), 'torn tail was trimmed');
  await s.session.seal(6); assert.ok((await s.replicator.drain()).done);
  const lines = readFileSync(s.journalPath, 'utf8').split('\n'); lines[2] = '{broken'; writeFileSync(s.journalPath, lines.join('\n'));
  assert.throws(() => s.makeReplicator(), { code: 'JOURNAL_CORRUPT' });
});
test('local vault verification: corrupted local write is refused at submit', async () => {
  const { w, s } = await setup({ seed: 't7' }), real = w.raw.local.get.bind(w.raw.local);
  w.raw.local.get = async (k) => { const b = await real(k); if (!b) return b; const c = Buffer.from(b); c[0] ^= 1; return c; };
  await assert.rejects(w.add(s, 0), { code: 'LOCAL_VERIFY_FAILED' }); assert.equal(s.replicator.chunks.size, 0, 'nothing is queued or manifested for a non-durable chunk');
});
test('protocol errors: not begun, bad seq, submit after seal, seal incomplete/extra', async () => {
  const w = await createWorld({ seed: 't8' }), s = w.createSession(1);
  await assert.rejects(s.replicator.submit(0, Buffer.from('x')), { code: 'NOT_BEGUN' }); await s.ready();
  for (const bad of [-1, 1.5, 'a']) await assert.rejects(s.replicator.submit(bad, Buffer.from('x')), { code: 'BAD_SEQ' });
  await w.add(s, 0); await w.add(s, 2); await assert.rejects(s.session.seal(2), { code: 'SEAL_INCOMPLETE' }); await w.add(s, 1);
  await assert.rejects(s.session.seal(2), { code: 'SEAL_INCOMPLETE' }, 'extra chunk beyond expected count'); await s.session.seal(3);
  await assert.rejects(w.add(s, 3), { code: 'SEALED' });
});
test('repair: local gone but one remote verified => other remote is filled from the verified remote copy', async () => {
  const { w, s } = await setup({ seed: 't10' });
  w.B.setDown(true); for (const q of range(4)) { await w.add(s, q); await s.replicator.step(); }
  assert.equal(s.replicator.summary().preserved, 4); w.raw.local._raw.clear(); w.B.setDown(false); w.clock.advance(600_000);
  await s.session.seal(4); assert.ok((await s.replicator.drain()).done);
  assert.equal(s.replicator.summary().redundant, 4); assert.ok(s.replicator.counters.repairs > 0); assert.equal(w.violations.length, 0);
});
test('journal of a different chunk set cannot be spliced in: conflicting resubmission is refused after restart', async () => {
  const { w, s } = await setup({ seed: 't11' }); await w.add(s, 0); await w.restart(s);
  await assert.rejects(s.replicator.submit(0, Buffer.from('y'.repeat(50))), { code: 'CHUNK_CONFLICT' });
  assert.equal((await w.add(s, 0)).duplicate, true, 'deterministic sealing => same plaintext after restart is recognised as the same chunk');
  assert.equal(sha256(await w.raw.local.get(chunkKey(s.handle, 0))), s.replicator.chunks.get(0).digest);
});
test('journal temp dir is real fs (no network): journal path lives under tmpdir', async () => {
  const { s } = await setup({ seed: 't12' }); assert.ok(s.journalPath.startsWith(mkdtempSync(join(tmpdir(), 'x-')).replace(/x-.*$/, '')));
});
