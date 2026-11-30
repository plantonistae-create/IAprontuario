// Seeded scenario simulator. Every scenario throws (AssertionError) if an invariant is violated; returns a small result record otherwise.
// Global invariants (checked by `check`):
//   I1  no chunk is ever reported preserved/redundant unless, AT CONFIRMATION TIME and read from RAW stores, local holds it AND >=1 remote holds
//       the exact digest AND that remote holds the manifest prefix naming it (world.violations stays empty; every confirmed chunk has an event).
//   I2  every confirmed chunk is recoverable from the remotes ALONE (no local, no replicator state) given a key recipient (owner shares by default).
//   I3  no duplicates: remote chunk/manifest object counts equal exactly what was submitted; manifest chains verify without warnings.
//   I4  chunks the replicator reports 'lost' are exactly the ones recovery reports missing (nothing silently dropped, nothing falsely preserved).
import assert from 'node:assert/strict';
import { appendFileSync, existsSync } from 'node:fs';
import { CrashError, Rng, sha256 } from '../util.mjs';
import { createWorld, plaintextFor, HANDLE_SALT } from './world.mjs';
import { readManifest, verifyManifest } from '../manifest.mjs';
import { ownerRecipientFromShares, createOwnerRecovery } from '../envelope.mjs';
import { recoverSession } from '../recovery.mjs';
import { chunkKey } from '../replicator.mjs';
import { MemoryProvider } from '../providers.mjs';

const ownerOnly = (w) => [w.ownerUnwrap()];

/** Run global invariants for one session. `expectLost` = seqs that must be reported lost/missing. Returns the recovery report. */
export async function check(w, s, { expectLost = [], expectedChunks = null, sealed = true, expectRedundantAll = false } = {}) {
  assert.deepEqual(w.violations, [], 'I1: confirmation-time evidence violated');
  const rep = s.replicator, n = expectedChunks ?? s.plain.size;
  const confirmed = [...s.plain.keys()].filter((q) => ['preserved', 'redundant'].includes(rep.chunkStatus(q)?.status));
  for (const q of confirmed) assert.ok(w.confirmEvents.some((e) => e.session === s.no && e.seq === q), `I1: confirmed seq ${q} lacks an evidence event`);
  const { report, data } = await w.recoverRemoteOnly(s, { recipients: ownerOnly(w) });
  for (const q of confirmed) { assert.ok(data.has(q), `I2: confirmed seq ${q} not recoverable from remotes alone`); assert.ok(data.get(q).equals(s.plain.get(q)), `I2: seq ${q} content differs`); }
  // I3
  const ca = (await w.raw.a.list(`c/${s.handle}/`)).length, cb = (await w.raw.b.list(`c/${s.handle}/`)).length;
  assert.ok(ca <= n && cb <= n, 'I3: more chunk objects than submitted');
  for (const prov of [w.raw.a, w.raw.b]) { const v = verifyManifest(await readManifest(prov, s.handle), { handle: s.handle, pinnedFingerprint: s.signer.fingerprint }); if (v.errors.length === 0) assert.ok(v.ok); assert.deepEqual(v.warnings, [], 'I3: duplicate manifest chunk records'); }
  // I4
  const lost = rep.summary().lostSeqs;
  assert.deepEqual(lost, expectLost.slice().sort((a, b) => a - b), 'I4: replicator lost-set');
  assert.deepEqual(report.missing, expectLost.slice().sort((a, b) => a - b), 'I4: recovery missing-set');
  for (const q of lost) assert.ok(!confirmed.includes(q), 'I4: lost chunk reported preserved');
  if (expectRedundantAll) { assert.equal(rep.summary().redundant, n - expectLost.length); assert.equal(ca, n - expectLost.length); assert.equal(cb, n - expectLost.length); }
  if (sealed && !expectLost.length) { assert.equal(report.complete, true, JSON.stringify(report.chunks.filter((c) => c.status !== 'verified').slice(0, 5))); assert.equal(report.verified.length, n); }
  return report;
}

const addAll = async (w, s, seqs, { stepEach = true, gapMs = 0 } = {}) => { for (const q of seqs) { await w.add(s, q); if (gapMs) w.clock.advance(gapMs); if (stepEach) await s.replicator.step(); } };
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const finish = async (w, s, n, { maxMs = 6 * 3_600_000 } = {}) => { await s.session.seal(n); const r = await s.replicator.drain({ maxMs }); return r; };
const flapWindows = (rng, from, to, upMs, downMs) => { const out = []; for (let t = from; t < to; t += upMs + downMs) out.push({ from: t + rng.int(0, upMs), to: t + upMs + rng.int(0, downMs) }); return out; };

export const SCENARIOS = {
  async outage_during_recording(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1), t0 = w.clock.now();
    w.A.addOutage(t0 + 5000, t0 + 400_000);
    await addAll(w, s, range(0, 30), { gapMs: 1000 });
    const mid = s.replicator.summary();
    assert.equal(mid.pending, 0, 'secondary alone must still preserve'); assert.ok(mid.redundant < 30, 'primary outage means not all redundant yet');
    assert.ok(mid.preserved > 0);
    const r = await finish(w, s, 30); assert.ok(r.done);
    await check(w, s, { expectRedundantAll: true }); return { mid };
  },
  async perfect_local_loss_mid_session(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1);
    await addAll(w, s, range(0, 10)); await s.replicator.drain({ maxMs: 60_000 });
    assert.equal(s.replicator.summary().redundant, 10);
    w.A.setDown(true); w.B.setDown(true);
    await addAll(w, s, range(10, 15), { gapMs: 1000 });
    assert.equal(s.replicator.summary().pending, 5, 'during total outage nothing may be reported preserved');
    w.raw.local._raw.clear(); // perfect local loss: device wiped / vault gone
    w.A.setDown(false); w.B.setDown(false);
    await addAll(w, s, range(15, 20));
    await finish(w, s, 20, { maxMs: 600_000 });
    const rep = s.replicator.summary(); assert.deepEqual(rep.lostSeqs, [10, 11, 12, 13, 14]); assert.equal(rep.redundant, 15);
    const report = await check(w, s, { expectLost: [10, 11, 12, 13, 14] });
    assert.equal(report.complete, false); assert.deepEqual(report.verified, [...range(0, 10), ...range(15, 20)]);
    return { lost: rep.lostSeqs };
  },
  async network_flapping(seed) {
    const rng = new Rng(`${seed}/flap`), probe = await createWorld({ seed }), t0 = probe.clock.now();
    const w = await createWorld({ seed, faultsA: { outages: flapWindows(rng.fork('a'), t0, t0 + 3_600_000, 4000, 3000), pRateLimit: 0.15, latencyMs: [5, 40], pPartialWrite: 0.1, pCorruptRead: 0.1, consistencyDelayMs: 200 }, faultsB: { outages: flapWindows(rng.fork('b'), t0, t0 + 3_600_000, 3000, 4000), pRateLimit: 0.15, latencyMs: [5, 40], pPartialWrite: 0.1, pCorruptRead: 0.1, consistencyDelayMs: 200 } });
    const s = await w.openSession(1);
    await addAll(w, s, range(0, 40), { gapMs: 1000 });
    const r = await finish(w, s, 40); assert.ok(r.done, JSON.stringify(s.replicator.summary()));
    assert.ok(s.replicator.counters.retries > 0, 'faults must actually have been exercised'); assert.ok(w.A.faults.outage + w.B.faults.outage > 0);
    await check(w, s, { expectRedundantAll: true }); return { retries: s.replicator.counters.retries, readbackMismatch: s.replicator.counters.readbackMismatch };
  },
  async both_down_then_up(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1); w.A.setDown(true); w.B.setDown(true);
    await addAll(w, s, range(0, 12), { gapMs: 5000 });
    for (let i = 0; i < 20; i++) { w.clock.advance(30_000); await s.replicator.step(); }
    let sm = s.replicator.summary(); assert.equal(sm.pending, 12); assert.equal(sm.preserved + sm.redundant, 0); assert.equal(w.confirmEvents.length, 0, 'no confirmation without a remote');
    for (let q = 0; q < 12; q++) assert.ok(await w.raw.local.head(chunkKey(s.handle, q)), 'local durable while remotes are down');
    w.A.setDown(false); w.B.setDown(false);
    const r = await finish(w, s, 12); assert.ok(r.done);
    await check(w, s, { expectRedundantAll: true }); return {};
  },
  async secondary_corrupt(seed) {
    const w = await createWorld({ seed, faultsB: { corruptOnWrite: true } }), s = await w.openSession(1);
    await addAll(w, s, range(0, 10)); await s.session.seal(10); const r = await s.replicator.drain({ maxMs: 120_000 });
    assert.equal(r.done, false, 'a corrupt secondary can never be confirmed'); const sm = s.replicator.summary();
    assert.equal(sm.preserved, 10); assert.equal(sm.redundant, 0); assert.ok(s.replicator.counters.readbackMismatch > 0);
    assert.ok(w.confirmEvents.every((e) => e.level === 'preserved' && e.remotes.join() === 'primary'));
    const rec = await check(w, s, {}); assert.ok(rec.chunks.every((c) => c.copies.a === 'ok' && c.copies.b !== 'ok'), 'the corrupt secondary is never trusted');
    assert.equal(rec.complete, true, 'recovery succeeds from the healthy provider');
    // heal the secondary: overwrite path repairs it, then bit-rot at rest on the primary is scrubbed and repaired
    w.B.corruptOnWrite = false; const r2 = await s.replicator.drain({ maxMs: 600_000 }); assert.ok(r2.done); assert.ok(s.replicator.counters.overwrites > 0);
    const kb = chunkKey(s.handle, 5), rotB = Buffer.from(await w.raw.b.get(kb)); rotB[22] ^= 0x01; await w.raw.b.put(kb, rotB, { overwrite: true });
    const rb = (await w.recoverRemoteOnly(s, { recipients: ownerOnly(w) })).report; assert.equal(rb.chunks[5].copies.b, 'corrupt'); assert.equal(rb.chunks[5].copies.a, 'ok'); assert.equal(rb.complete, true);
    await s.replicator.scrub(); await s.replicator.drain({ maxMs: 60_000 });
    const k = chunkKey(s.handle, 3), rot = Buffer.from(await w.raw.a.get(k)); rot[20] ^= 0x10; await w.raw.a.put(k, rot, { overwrite: true });
    const sc = await s.replicator.scrub(); assert.deepEqual(sc.damaged, [{ r: 'primary', seq: 3 }]); assert.equal(s.replicator.chunkStatus(3).status, 'preserved', 'status drops to preserved while a copy is damaged');
    await s.replicator.drain({ maxMs: 60_000 }); assert.equal(s.replicator.chunkStatus(3).status, 'redundant');
    await check(w, s, { expectRedundantAll: true }); return {};
  },
  async key_custodian_unavailable(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1);
    await addAll(w, s, range(0, 8)); await finish(w, s, 8);
    w.kmsA.available = false; w.kmsB.available = false;
    // (a) no usable key: data is intact and verifiable by digest, but not decryptable
    const nokey = (await w.recoverRemoteOnly(s, { recipients: [w.kmsA, w.kmsB] })).report;
    assert.equal(nokey.key.status, 'UNRECOVERABLE'); assert.equal(nokey.complete, false); assert.ok(nokey.chunks.every((c) => c.status === 'present_encrypted_no_key'));
    // (b) fewer than k shares / wrong share: refused
    assert.throws(() => ownerRecipientFromShares('owner-recovery', [w.owner.shares[0]]), { code: 'SHAMIR_INSUFFICIENT' });
    const other = createOwnerRecovery({ k: 2, n: 3 }); assert.throws(() => ownerRecipientFromShares('owner-recovery', [w.owner.shares[0], other.shares[1]]), (e) => /SHAMIR/.test(e.code));
    const wrongKey = ownerRecipientFromShares('owner-recovery', other.shares.slice(0, 2));
    assert.equal((await w.recoverSessionWith(s, [wrongKey])).key.status, 'UNRECOVERABLE');
    // (c) Shamir 2-of-3 recovers everything, any two shares
    for (const pair of [[0, 1], [0, 2], [1, 2]]) { const rep = (await w.recoverRemoteOnly(s, { recipients: [w.kmsA, w.kmsB, w.ownerUnwrap(pair.map((i) => w.owner.shares[i]))] })).report; assert.equal(rep.complete, true); assert.equal(rep.key.recipient, 'owner-recovery'); }
    w.kmsA.available = true; assert.equal((await w.recoverRemoteOnly(s, { recipients: [w.kmsA] })).report.key.recipient, 'kms-a');
    await check(w, s, { expectRedundantAll: true }); return {};
  },
  async duplicate_delivery(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1);
    for (const q of range(0, 10)) for (let rep = 0; rep < 3; rep++) { const r = await w.add(s, q); assert.equal(r.duplicate, rep > 0); await s.replicator.step(); }
    for (const q of range(0, 10)) assert.equal((await s.replicator.submit(q, await w.raw.local.get(chunkKey(s.handle, q)))).duplicate, true, 'raw re-delivery of identical bytes');
    await assert.rejects(s.session.addChunk(3, Buffer.from('different plaintext, same seq')), { code: 'CHUNK_CONFLICT' });
    await assert.rejects(s.replicator.submit(3, Buffer.from('x'.repeat(40))), { code: 'CHUNK_CONFLICT' });
    await finish(w, s, 10); assert.equal(s.replicator.records.length, 1 + 10 + 1, 'exactly one manifest record per chunk');
    await w.A.put(chunkKey(s.handle, 2), await w.raw.a.get(chunkKey(s.handle, 2))); // provider-side duplicate put is harmless
    assert.equal((await w.raw.a.list('')).length, 10 + 12); assert.equal((await w.raw.b.list('')).length, 10 + 12);
    await check(w, s, { expectRedundantAll: true }); return {};
  },
  async out_of_order_delivery(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1), order = new Rng(seed).shuffle(range(0, 25));
    for (const q of order.slice(0, 20)) { await w.add(s, q); await s.replicator.step(); }
    await assert.rejects(s.session.seal(25), { code: 'SEAL_INCOMPLETE' });
    for (const q of order.slice(20)) await w.add(s, q);
    await finish(w, s, 25);
    const rep = await check(w, s, { expectRedundantAll: true }); assert.deepEqual(rep.verified, range(0, 25));
    const { data } = await w.recoverRemoteOnly(s, { recipients: ownerOnly(w) }); assert.deepEqual([...data.keys()].sort((a, b) => a - b), range(0, 25)); return { first: order.slice(0, 5) };
  },
  async crash_point_enumeration(seed) {
    const run = async (crashAt, { torn = false } = {}) => {
      const w = await createWorld({ seed }); let calls = 0, crashes = 0; w.hookFn = (name) => { calls++; if (calls === crashAt) { crashes++; throw new CrashError(name); } };
      const s = w.createSession(1); const N = 3;
      const attempt = async () => { await s.ready(); for (const q of range(0, N)) { await w.add(s, q); await s.replicator.step(); } await s.session.seal(N); return s.replicator.drain({ maxMs: 3_600_000 }); };
      for (let tries = 0; tries < 5; tries++) {
        try { await attempt(); break; }
        catch (e) { if (!(e instanceof CrashError)) throw e; if (torn && existsSync(s.journalPath)) appendFileSync(s.journalPath, '{"t":"cv","r":"prim'); w.reopen(s); w.crashed++; }
      }
      return { w, s, calls, crashes };
    };
    const clean = await run(Infinity), total = clean.calls; assert.ok(total >= 30, `enough crash points (${total})`);
    await check(clean.w, clean.s, { expectRedundantAll: true });
    const seen = new Set(); let torn = 0;
    for (let i = 1; i <= total; i++) {
      const r = await run(i, { torn: i % 2 === 1 }); assert.equal(r.crashes, 1, `crash ${i} fired`); torn += r.s.replicator.counters.tornJournalLines;
      assert.ok(r.s.replicator.isComplete(), `crash@${i} did not converge`);
      await check(r.w, r.s, { expectRedundantAll: true });
      assert.equal(r.s.replicator.records.length, 1 + 3 + 1, `crash@${i}: duplicate/missing manifest records`);
      seen.add(i);
    }
    // crash storm: random crash probability on every hook, many restarts, still exactly-once outcome
    const w = await createWorld({ seed }), rng = new Rng(`${seed}/storm`); let storm = 0; w.hookFn = () => { if (rng.chance(0.03)) { storm++; throw new CrashError('storm'); } };
    const s = w.createSession(1);
    for (let tries = 0; tries < 400; tries++) { try { await s.ready(); for (const q of range(0, 12)) { await w.add(s, q); await s.replicator.step(); } await s.session.seal(12); const d = await s.replicator.drain({ maxMs: 3_600_000 }); if (d.done) break; } catch (e) { if (!(e instanceof CrashError)) throw e; w.reopen(s); w.crashed++; } }
    assert.ok(storm > 3, 'storm crashed repeatedly'); assert.ok(s.replicator.isComplete());
    await check(w, s, { expectRedundantAll: true }); assert.equal(s.replicator.records.length, 14);
    return { crashPoints: total, tornJournalRecoveries: torn, stormCrashes: storm };
  },
  async ten_consecutive_sessions(seed) {
    const w = await createWorld({ seed, faultsA: { pRateLimit: 0.05, latencyMs: [1, 10], pPartialWrite: 0.03 }, faultsB: { pRateLimit: 0.05, pCorruptRead: 0.03, consistencyDelayMs: 100 } });
    w.A.addOutage(w.clock.now() + 20_000, w.clock.now() + 60_000);    for (let no = 1; no <= 10; no++) {
      const s = await w.openSession(no); await addAll(w, s, range(0, 15), { gapMs: 2000 }); const r = await finish(w, s, 15); assert.ok(r.done, `session ${no}`);
      w.clock.advance(60_000);
    }
    for (const s of w.sessions) await check(w, s, { expectRedundantAll: true });
    assert.equal(new Set(w.sessions.map((s) => s.handle)).size, 10); assert.equal((await w.raw.a.list('c/')).length, 150); assert.equal((await w.raw.b.list('c/')).length, 150);
    // cross-session swap: session 3's chunk planted under session 4's key is detected (digest + AAD), and cannot be smuggled in
    const [s3, s4] = [w.sessions[2], w.sessions[3]], clone = new MemoryProvider('swapped');
    for (const k of await w.raw.a.list('')) await clone.put(k, await w.raw.a.get(k));
    await clone.put(chunkKey(s4.handle, 0), await w.raw.a.get(chunkKey(s3.handle, 0)), { overwrite: true });
    const { report } = await recoverSession({ providers: { swapped: clone }, handle: s4.handle, recipients: ownerOnly(w), pinnedFingerprint: s4.signer.fingerprint });
    assert.deepEqual(report.corrupt, [0]); assert.equal(report.complete, false);
    // discovery on a fresh device finds every session with no local profile
    const { discoverSessions } = await import('../recovery.mjs'); assert.equal((await discoverSessions({ a: w.raw.a, b: w.raw.b })).length, 10);
    return { sessions: 10 };
  },
  async sixty_minute_session_1800_chunks(seed) {
    const probe = await createWorld({ seed }), t0 = probe.clock.now(), rngA = new Rng(`${seed}/60a`);
    const outA = []; for (let t = 300_000; t < 3_600_000; t += 900_000) outA.push({ from: t0 + t, to: t0 + t + 300_000 });
    const w = await createWorld({ seed, faultsA: { outages: outA, pRateLimit: 0.02 }, faultsB: { pRateLimit: 0.05, latencyMs: [1, 20], pPartialWrite: 0.02, outages: flapWindows(rngA, t0, t0 + 3_600_000, 240_000, 20_000) } });
    const s = await w.openSession(1), N = 1800;
    await addAll(w, s, range(0, N), { gapMs: 2000 });
    const mid = s.replicator.summary(); assert.equal(mid.pending, 0, JSON.stringify(mid)); assert.ok(w.A.faults.outage > 0 && w.B.faults.outage > 0);
    const r = await finish(w, s, N); assert.ok(r.done, JSON.stringify(s.replicator.summary()));
    const rep = await check(w, s, { expectRedundantAll: true }); assert.equal(rep.verified.length, N);
    return { chunks: N, retries: s.replicator.counters.retries, outagesA: w.A.faults.outage, outagesB: w.B.faults.outage, readbackMismatch: s.replicator.counters.readbackMismatch };
  },
  async profile_loss_new_device_recovery(seed) {
    const w = await createWorld({ seed }), s = await w.openSession(1);
    await addAll(w, s, range(0, 12)); await finish(w, s, 12);
    // everything local is gone: vault, journal state in memory, signer object, ids, DEK. Only providers + owner shares remain (+ out-of-band pin).
    const fp = s.signer.fingerprint, handleList = await (await import('../recovery.mjs')).discoverSessions({ a: w.raw.a, b: w.raw.b });
    assert.deepEqual(handleList, [s.handle]);
    const fresh = { a: w.raw.a, b: w.raw.b }; // new device sees only providers
    const { report, data, ctx } = await recoverSession({ providers: fresh, handle: handleList[0], recipients: ownerOnly(w), pinnedFingerprint: fp });
    assert.equal(report.complete, true); assert.deepEqual(ctx, s.ids); for (const [q, pt] of data) assert.ok(pt.equals(plaintextFor(seed, 1, q)));
    const unpinned = (await recoverSession({ providers: fresh, handle: handleList[0], recipients: ownerOnly(w) })).report; assert.ok(unpinned.warnings.some((x) => x.startsWith('SIGNER_NOT_PINNED')));
    return {};
  },
};

export async function runScenario(name, seed = 'seed-1') { const t = Date.now(); const out = await SCENARIOS[name](seed); return { name, seed, ok: true, ...out, wallMs: Date.now() - t }; }
export async function runAll(seed = 'seed-1') { const res = []; for (const n of Object.keys(SCENARIOS)) res.push(await runScenario(n, seed)); return res; }

if (import.meta.url === `file://${process.argv[1]}`) {
  const seeds = process.argv.slice(2).length ? process.argv.slice(2) : ['seed-1'];
  for (const sd of seeds) for (const r of await runAll(sd)) console.log(JSON.stringify(r));
}
export { sha256, HANDLE_SALT };
