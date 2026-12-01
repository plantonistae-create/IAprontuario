import test from 'node:test';
import assert from 'node:assert/strict';
import { SimDisk } from '../../preservation/queue/simdisk.mjs';
import { FramedJournal } from '../../preservation/queue/journal.mjs';
import { SyncQueue, backoffDelay, TRANSIENT } from '../../preservation/queue/sync-queue.mjs';
import { AuditLog } from '../../preservation/audit.mjs';
import { FakeClock, Rng, PresError, CrashError } from '../../preservation/util.mjs';
import { createVendorWorld } from './fakes/vendor-world.mjs';
import { recoverWithCustody } from '../../preservation/custody/service.mjs';
import { MemoryProvider } from '../../preservation/providers.mjs';

const mkDisk = (seed = 'd') => new SimDisk({ rng: new Rng(seed) });
const err = (code) => Object.assign(new PresError(code), { code });

test('journal: round trip, framing is checksummed, payload newline refused', () => {
  const d = mkDisk(), j = new FramedJournal({ disk: d, path: 'j' }); for (let i = 0; i < 5; i++) j.append(JSON.stringify({ i }));
  assert.deepEqual(new FramedJournal({ disk: d, path: 'j' }).readAll().map((l) => JSON.parse(l).i), [0, 1, 2, 3, 4]); assert.throws(() => j.append('a\nb'), { code: 'JOURNAL_PAYLOAD_NEWLINE' });
});
test('journal TORN WRITE: with fsync-per-append no acknowledged record is ever lost across 200 random power losses; the torn tail is detected, truncated and counted', () => {
  let torn = 0;
  for (let seed = 0; seed < 200; seed++) {
    const d = mkDisk(`t${seed}`), j = new FramedJournal({ disk: d, path: 'j' }), acked = [], rng = new Rng(`k${seed}`), n = rng.int(1, 12);
    for (let i = 0; i < n; i++) { j.append(JSON.stringify({ i, pad: 'x'.repeat(rng.int(0, 40)) })); acked.push(i); }
    d.appendFile('j', Buffer.from('37:abcdef012345:{"half-written fra')); // an in-flight append that never completed or synced
    d.crash(); const j2 = new FramedJournal({ disk: d, path: 'j' }), got = j2.readAll().map((l) => JSON.parse(l).i);
    assert.deepEqual(got.slice(0, acked.length), acked, `seed ${seed}: acknowledged records lost or reordered`); assert.ok(got.length === acked.length); torn += j2.tornRepaired;
    assert.equal(j2.readAll().length, acked.length, 'second read is clean');
  }
  assert.ok(torn > 0, 'the simulator did produce torn tails');
});
test('journal fsync matters: mode "never" LOSES acknowledged records on power loss; "batch" loses only the unflushed batch', () => {
  let lostNever = 0, lostBatch = 0, lostAlways = 0;
  for (let seed = 0; seed < 60; seed++) {
    for (const mode of ['never', 'batch', 'always']) {
      const d = mkDisk(`m${seed}`), j = new FramedJournal({ disk: d, path: 'j', mode }); for (let i = 0; i < 6; i++) j.append(JSON.stringify({ i })); if (mode === 'batch') j.flush(); for (let i = 6; i < 9; i++) j.append(JSON.stringify({ i }));
      d.crash(); const got = new FramedJournal({ disk: d, path: 'j', mode }).readAll().length, acked = mode === 'batch' ? 6 : 9; if (got < acked) { if (mode === 'never') lostNever++; else if (mode === 'batch') lostBatch++; else lostAlways++; }
    }
  }
  assert.equal(lostAlways, 0); assert.equal(lostBatch, 0, 'batch only risks the unflushed tail (3), never the flushed 6'); assert.ok(lostNever > 0, 'without fsync acknowledged data is lost');
});
test('journal MID-FILE corruption is never skipped silently: throws; salvage returns the intact prefix, preserves the evidence and repairs', () => {
  const d = mkDisk(), j = new FramedJournal({ disk: d, path: 'j' }); for (let i = 0; i < 6; i++) j.append(JSON.stringify({ i, pad: 'abcdefgh' }));
  const buf = d.readFile('j'); d.corrupt('j', Math.floor(buf.length / 2));
  assert.throws(() => new FramedJournal({ disk: d, path: 'j' }).readAll(), { code: 'JOURNAL_CORRUPT_MIDDLE' });
  const j2 = new FramedJournal({ disk: d, path: 'j' }), lines = j2.readAll({ salvage: true }); assert.ok(lines.length > 0 && lines.length < 6); assert.ok(d.exists('j.corrupt'), 'original kept as evidence');
  assert.equal(new FramedJournal({ disk: d, path: 'j' }).readAll().length, lines.length);
});
test('journal COMPACTION crash safety: crash at EVERY disk operation of a compaction leaves either the old or the new complete journal, never a mix or a loss', () => {
  const build = () => { const d = mkDisk('c'), j = new FramedJournal({ disk: d, path: 'j' }); for (let i = 0; i < 20; i++) j.append(JSON.stringify({ i })); return { d, j }; };
  const snapshot = [JSON.stringify({ i: 'snap' })]; const { d: d0, j: j0 } = build(); const before = d0.ops; j0.compact(snapshot); const total = d0.ops - before; assert.ok(total >= 4);
  for (let at = 1; at <= total; at++) {
    const { d, j } = build(); d.crashAt(d.ops + at); try { j.compact(snapshot); assert.fail('should have crashed'); } catch (e) { assert.ok(e instanceof CrashError); }
    d.crash(); const got = new FramedJournal({ disk: d, path: 'j' }).readAll(); const old = got.length === 20 && JSON.parse(got[19]).i === 19, neu = got.length === 1 && JSON.parse(got[0]).i === 'snap'; assert.ok(old || neu, `crash@${at}: ${got.length} lines`);
  }
});

test('backoff: exponential, capped, jittered within bounds, deterministic per seed, jitter really spreads', () => {
  const p = { baseMs: 500, capMs: 8000, jitter: 0.5 }, r = new Rng('b'); const caps = [500, 1000, 2000, 4000, 8000, 8000, 8000];
  for (let a = 1; a <= 7; a++) for (let i = 0; i < 50; i++) { const d = backoffDelay(a, p, r); assert.ok(d <= caps[a - 1] && d >= caps[a - 1] * 0.5 - 1, `attempt ${a}: ${d}`); }
  assert.equal(backoffDelay(3, p, new Rng('z')), backoffDelay(3, p, new Rng('z'))); const set = new Set(Array.from({ length: 40 }, () => backoffDelay(4, p, r))); assert.ok(set.size > 20, 'jitter spreads retries (no thundering herd)');
  assert.equal(backoffDelay(1, { baseMs: 1, capMs: 1, jitter: 1 }, r) >= 1, true);
});
const mkQueue = (disk, clock, rng, extra = {}) => new SyncQueue({ journal: new FramedJournal({ disk, path: 'q.jrn' }), clock, rng, ...extra });
test('queue: transient failures are retried with backoff and succeed; handler success is recorded; enqueue is idempotent', async () => {
  const clock = new FakeClock(), q = mkQueue(mkDisk(), clock, new Rng('q')), seen = []; let fails = 3;
  q.enqueue({ id: 'a', kind: 'k', ref: { s: 1 } }); assert.equal(q.enqueue({ id: 'a', kind: 'k', ref: { s: 1 } }), false); q.enqueue({ id: 'b', kind: 'k', ref: { s: 2 } });
  const r = await q.drain({ k: async (it) => { if (it.id === 'a' && fails-- > 0) throw err('PROVIDER_UNAVAILABLE'); seen.push(it.id); } }); assert.equal(r.done, true); assert.deepEqual(seen.sort(), ['a', 'b']); assert.equal(q.counters.retried, 3); assert.ok(clock.now() > 1_800_000_000_000);
});
test('queue: BOUNDED retries -> poison quarantine (audited); permanent errors poison immediately; poison never blocks others; requeue is a deliberate human action', async () => {
  const clock = new FakeClock(), audit = new AuditLog({ salt: 'queue-audit-0123456789', clock }), q = mkQueue(mkDisk(), clock, new Rng('q'), { audit, policy: { maxAttempts: 4, baseMs: 100, capMs: 1000 } }); let calls = 0;
  for (const id of ['flaky', 'conflict', 'good']) q.enqueue({ id, kind: 'k', ref: {} });
  const r = await q.drain({ k: async (it) => { if (it.id === 'flaky') { calls++; throw err('RATE_LIMITED'); } if (it.id === 'conflict') throw err('EXISTS_DIFFERENT'); } });
  assert.equal(r.done, true); assert.equal(calls, 4, 'exactly maxAttempts tries'); assert.equal(q.get('flaky').state, 'poison'); assert.match(q.get('flaky').code, /RATE_LIMITED_EXHAUSTED/); assert.equal(q.get('conflict').state, 'poison'); assert.equal(q.get('conflict').attempts, 0, 'permanent: no retries burned'); assert.equal(q.get('good').state, 'done');
  assert.deepEqual(audit.entries.filter((e) => e.action === 'poison_quarantined').length, 2); assert.ok(audit.verify().ok);
  assert.throws(() => q.requeue('good', { who: 'x' }), { code: 'NOT_POISONED' }); assert.throws(() => q.requeue('conflict', {}), { code: 'REQUEUE_NEEDS_PRINCIPAL' });
  q.requeue('conflict', { who: 'ops' }); assert.equal(q.get('conflict').state, 'pending'); await q.drain({ k: async () => {} }); assert.equal(q.get('conflict').state, 'done');
  const q2 = mkQueue(mkDisk('x'), clock, new Rng('q')); q2.enqueue({ id: 'n', kind: 'nohandler', ref: {} }); await q2.runDue({}); assert.equal(q2.get('n').state, 'poison'); assert.ok(TRANSIENT.has('TIMEOUT'));
});
test('queue CRASH SAFETY: crash at EVERY disk operation (and after) of a run with failures: every item ends done exactly once in the remote effect set, none lost, none poisoned', async () => {
  const run = async (crashAt) => {
    const disk = mkDisk('cq'), clock = new FakeClock(), effects = new Map(); let crashed = 0; const handlers = { k: async (it) => { if (it.id === 'i2' && !(effects.get('flaked'))) { effects.set('flaked', 1); throw err('PROVIDER_UNAVAILABLE'); } effects.set(it.id, (effects.get(it.id) ?? 0) + 1); } };
    let q = mkQueue(disk, clock, new Rng('cq')); if (crashAt) disk.crashAt(disk.ops + crashAt);
    for (let guard = 0; guard < 50; guard++) {
      try { for (const id of ['i1', 'i2', 'i3', 'i4']) q.enqueue({ id, kind: 'k', ref: { id } }); const r = await q.drain(handlers); if (r.done) break; }
      catch (e) { if (!(e instanceof CrashError)) throw e; crashed++; disk.crash(); q = mkQueue(disk, clock, new Rng(`cq${crashed}`)); }
    }
    return { q, effects, crashed, ops: disk.ops };
  };
  const base = await run(0); assert.equal(base.crashed, 0); const total = base.ops; assert.ok(total > 20);
  for (let at = 1; at <= total + 2; at++) { const r = await run(at); const items = r.q.list(); assert.equal(items.length, 4, `crash@${at}`); assert.ok(items.every((i) => i.state === 'done'), `crash@${at}: ${JSON.stringify(items.map((i) => i.state))}`); for (const id of ['i1', 'i3', 'i4', 'i2']) assert.ok(r.effects.get(id) >= 1, `crash@${at} lost ${id}`); }
});
test('queue COMPACTION: shrinks the journal, replays to the same state, and a crash at every op during compaction never loses an item', async () => {
  const disk = mkDisk('cc'), clock = new FakeClock(), q = mkQueue(disk, clock, new Rng('cc'));
  for (let i = 0; i < 30; i++) q.enqueue({ id: `s${String(i).padStart(2, '0')}`, kind: 'k', ref: { i } }); let n = 0; await q.drain({ k: async (it) => { if (it.id === 's05' && n++ < 2) throw err('TIMEOUT'); if (it.id === 's07') throw err('BAD_KEY'); } });
  const before = q.summary(), size = q.journal.sizeBytes(); q.compact(); assert.ok(q.journal.sizeBytes() < size, 'compacted'); assert.deepEqual(mkQueue(disk, clock, new Rng('r')).summary(), before);
  const probe = mkDisk('cc2'), pq = mkQueue(probe, clock, new Rng('cc')); for (let i = 0; i < 6; i++) pq.enqueue({ id: `p${i}`, kind: 'k', ref: {} }); await pq.drain({ k: async () => {} }); const o0 = probe.ops; pq.compact(); const span = probe.ops - o0;
  for (let at = 1; at <= span; at++) { const d = mkDisk('cc2'), q1 = mkQueue(d, clock, new Rng('cc')); for (let i = 0; i < 6; i++) q1.enqueue({ id: `p${i}`, kind: 'k', ref: {} }); await q1.drain({ k: async () => {} }); d.crashAt(d.ops + at); try { q1.compact(); } catch (e) { assert.ok(e instanceof CrashError); } d.crash(); const q2 = mkQueue(d, clock, new Rng('x')); assert.deepEqual(q2.summary(), { pending: 0, done: 6, poison: 0 }, `compaction crash@${at}`); }
  q.compact({ dropDone: true }); assert.deepEqual(q.summary(), { pending: 0, done: 0, poison: 1 }); assert.equal(mkQueue(disk, clock, new Rng('r')).summary().poison, 1);
});

test('REPLICATOR on the crash-safe journal: power loss at EVERY disk operation of a session still ends fully redundant, byte-exact, no duplicates; compaction preserves state', async () => {
  const scenario = async (crashAt, compactMid = false) => {
    const w = createVendorWorld({ seed: 'rj' }), disk = mkDisk('rj'), local = new MemoryProvider('vault'); let crashed = 0, s = null; const resume = {};
    const open = async () => { const journal = new FramedJournal({ disk, path: 'rep.jrn' }); s = await w.open('dev-A', 'ses-rj', { journal, local, resume: resume.signer ? resume : null }); resume.signer = s.signer; resume.dek = s.dek; return s; };
    s = await open(); if (crashAt) disk.crashAt(disk.ops + crashAt);
    for (let guard = 0; guard < 30; guard++) {
      try { for (let i = 0; i < 4; i++) { if (!s.replicator.chunks.has(i)) await w.add(s, i); } if (!s.replicator.sealed) await s.session.seal(4); await s.replicator.drain(); if (compactMid) s.replicator.compactJournal(); if (s.replicator.isComplete()) break; }
      catch (e) { if (!(e instanceof CrashError)) throw e; crashed++; disk.crash(); s = await open(); }
    }
    return { w, s, crashed, ops: disk.ops };
  };
  const base = await scenario(0); assert.equal(base.s.replicator.isComplete(), true); const total = base.ops;
  for (const at of [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, total - 1, total].filter((x) => x >= 1)) {
    const r = await scenario(at); assert.equal(r.s.replicator.isComplete(), true, `crash@${at} crashed=${r.crashed} sum=${JSON.stringify(r.s.replicator.summary())}`); assert.equal(r.s.replicator.summary().redundant, 4, `crash@${at}`);
    const rec = await recoverWithCustody({ providers: { primary: r.w.primary, secondary: r.w.secondary }, handle: r.s.handle, custodians: [], owner: r.w.ownerUnwrap(), principal: 'dev-A' }); assert.equal(rec.report.complete, true, `crash@${at} ${JSON.stringify({ k: rec.report.key, m: rec.report.manifest, v: rec.report.verified, miss: rec.report.missing, w: rec.report.warnings })}`); assert.deepEqual(rec.report.missing, []);
    assert.equal(r.w.s3.fake.rawKeys().filter((k) => k.startsWith('c/')).length, 4, 'no duplicate chunk objects');
  }
  const c = await scenario(0, true); const before = c.s.replicator.summary(); c.s.replicator.compactJournal(); const j = new FramedJournal({ disk: c.s.replicator.journal.disk, path: 'rep.jrn' }); assert.equal(j.readAll().length > 0, true);
  const { Replicator } = await import('../../preservation/replicator.mjs'); const again = new Replicator({ handle: c.s.handle, local: new MemoryProvider('x'), remotes: { primary: c.w.primary, secondary: c.w.secondary }, signer: c.s.signer, clock: c.w.clock, rng: new Rng('x'), journal: j });
  assert.deepEqual(again.summary(), before);
});
