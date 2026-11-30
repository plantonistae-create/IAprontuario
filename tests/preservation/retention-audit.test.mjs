import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../../preservation/sim/world.mjs';
import { RetentionManager } from '../../preservation/retention.mjs';
import { AuditLog, AUDIT_ACTIONS } from '../../preservation/audit.mjs';
import { MemoryProvider } from '../../preservation/providers.mjs';
import { FakeClock } from '../../preservation/util.mjs';

const DAY = 86_400_000, SALT = 'audit-salt-0123456789';
async function env({ retainDays = 10, graceDays = 3 } = {}) {
  const w = await createWorld({ seed: 'ret' }), s = await w.openSession(1);
  for (let q = 0; q < 4; q++) await w.add(s, q); await s.session.seal(4); await s.replicator.drain();
  const audit = new AuditLog({ salt: SALT, clock: w.clock, forbid: ['own-sim', 'enc-1', 'ses-1', 'dr.alice', 'dr.bob'] });
  const spies = { a: spy(w.raw.a), b: spy(w.raw.b) };
  const ret = new RetentionManager({ clock: w.clock, audit, providers: spies, policy: { retainDays, graceDays } }); ret.registerSession(s.handle);
  return { w, s, audit, ret, spies, count: async () => (await w.raw.a.list('')).length + (await w.raw.b.list('')).length };
}
const spy = (p) => { const calls = []; return new Proxy(p, { get: (t, k) => (k === 'delete' ? async (...a) => { calls.push(a[0]); return t.delete(...a); } : k === 'calls' ? calls : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }); };

test('deletion is NEVER triggered by logout: logout hook is a no-op, no delete calls, data intact', async () => {
  const { ret, spies, count, audit } = await env(); const n = await count();
  assert.deepEqual(ret.onLogout('dr.alice'), { deleted: 0 }); assert.equal(spies.a.calls.length + spies.b.calls.length, 0); assert.equal(await count(), n);
  assert.equal(audit.entries.at(-1).action, 'logout_noop');
});
test('accidental-deletion protection: every shortcut is refused and data stays', async () => {
  const { w, s, ret, count } = await env(), n = await count(), h = s.handle;
  assert.throws(() => ret.requestDeletion(h, { requester: 'dr.alice' }), { code: 'RETENTION_ACTIVE' });
  w.clock.advance(11 * DAY); const t = ret.requestDeletion(h, { requester: 'dr.alice' }); assert.equal(t.state, 'pending_grace');
  await assert.rejects(ret.execute(t.id, { who: 'dr.alice' }), { code: 'NOT_AUTHORIZED' }, 'tombstone alone deletes nothing');
  assert.throws(() => ret.authorizeDeletion(t.id, { authorizer: 'dr.bob' }), { code: 'GRACE_NOT_ELAPSED' });
  w.clock.advance(3 * DAY); assert.throws(() => ret.authorizeDeletion(t.id, { authorizer: 'dr.alice' }), { code: 'SECOND_AUTHORIZATION_REQUIRED' }, 'requester cannot self-authorize');
  assert.throws(() => ret.requestDeletion(h, { requester: 'dr.bob' }), { code: 'TOMBSTONE_EXISTS' });
  assert.equal(await count(), n, 'nothing deleted by any refused step');
  ret.authorizeDeletion(t.id, { authorizer: 'dr.bob' }); assert.throws(() => ret.authorizeDeletion(t.id, { authorizer: 'dr.bob' }), { code: 'BAD_TOMBSTONE_STATE' });
});
test('providers refuse unguarded deletes even if the retention module is bypassed', async () => {
  const { w, s } = await env(); for (const p of [w.raw.a, w.raw.b]) await assert.rejects(p.delete(`c/${s.handle}/00000000`, { kind: 'deletion-authorization', tombstoneId: 'x' }), { code: 'DELETE_NOT_AUTHORIZED' });
});
test('legal hold blocks request, authorization and execution; releasing it re-enables the flow', async () => {
  const { w, s, ret, count } = await env({ retainDays: 1, graceDays: 1 }), h = s.handle; w.clock.advance(2 * DAY);
  ret.setLegalHold(h, true, 'dr.alice'); assert.throws(() => ret.requestDeletion(h, { requester: 'dr.alice' }), { code: 'LEGAL_HOLD' });
  ret.setLegalHold(h, false, 'dr.alice'); const t = ret.requestDeletion(h, { requester: 'dr.alice' }); w.clock.advance(2 * DAY);
  ret.setLegalHold(h, true, 'dr.bob'); assert.throws(() => ret.authorizeDeletion(t.id, { authorizer: 'dr.bob' }), { code: 'LEGAL_HOLD' });
  ret.setLegalHold(h, false, 'dr.bob'); ret.authorizeDeletion(t.id, { authorizer: 'dr.bob' }); ret.setLegalHold(h, true, 'dr.bob');
  await assert.rejects(ret.execute(t.id, { who: 'dr.bob' }), { code: 'LEGAL_HOLD' }); assert.ok((await count()) > 0);
});
test('full two-step flow deletes exactly this session on every provider; cancel path restores eligibility; other sessions untouched', async () => {
  const { w, s, ret, count, audit } = await env({ retainDays: 1, graceDays: 2 }), other = await w.openSession(2); await w.add(other, 0); await other.session.seal(1); await other.replicator.drain(); ret.registerSession(other.handle);
  w.clock.advance(2 * DAY); const t1 = ret.requestDeletion(s.handle, { requester: 'dr.alice' }); ret.cancelDeletion(t1.id, { who: 'dr.alice' });
  await assert.rejects(ret.execute(t1.id, { who: 'dr.bob' }), { code: 'NOT_AUTHORIZED' });
  const t2 = ret.requestDeletion(s.handle, { requester: 'dr.alice' }); w.clock.advance(3 * DAY); ret.authorizeDeletion(t2.id, { authorizer: 'dr.bob' });
  const before = await count(), r = await ret.execute(t2.id, { who: 'dr.bob' }); assert.equal(r.deleted, 2 * (4 + 6)); assert.equal(await count(), before - r.deleted);
  assert.deepEqual(await w.raw.a.list(`c/${s.handle}/`), []); assert.ok((await w.raw.a.list(`c/${other.handle}/`)).length === 1);
  await assert.rejects(ret.execute(t2.id, { who: 'dr.bob' }), { code: 'NOT_AUTHORIZED' }, 'cannot execute twice');
  assert.ok(audit.verify().ok); assert.ok(audit.entries.some((e) => e.action === 'deletion_executed' && e.meta.count === r.deleted));
});
test('audit: hash chain detects tamper/reorder/truncation-in-middle; no plaintext ids; only allowlisted metadata', async () => {
  const { audit, ret, w, s } = await env({ retainDays: 0 }); ret.requestDeletion(s.handle, { requester: 'dr.alice' }); ret.onLogout('dr.bob'); audit.append({ actor: 'dr.alice', action: 'recovery_attempt', target: s.handle, meta: { seq: 3, remote: 'primary' } });
  assert.ok(audit.verify().ok); const ser = JSON.stringify(audit.entries); for (const id of ['own-sim', 'enc-1', 'ses-1', 'dr.alice', 'dr.bob', s.handle]) assert.ok(!ser.includes(id), `no plaintext ${id}`);
  assert.equal(audit.entries[0].actor_h, audit.hashId('actor', 'dr.alice')); assert.match(audit.entries[0].actor_h, /^[0-9a-f]{32}$/);
  const e = structuredClone(audit.entries);
  const t1 = structuredClone(e); t1[1].outcome = 'refused'; assert.equal(AuditLog.verify(t1).code, 'TAMPERED');
  const t2 = structuredClone(e); [t2[0], t2[1]] = [t2[1], t2[0]]; assert.ok(!AuditLog.verify(t2).ok);
  const t3 = structuredClone(e); t3.splice(1, 1); assert.ok(!AuditLog.verify(t3).ok);
  const t4 = structuredClone(e); t4[0].actor_h = 'f'.repeat(32); assert.equal(AuditLog.verify(t4).code, 'TAMPERED');
  for (const meta of [{ text: 'queixa' }, { transcript: 'x' }, { reason_code: 'Has Spaces And Caps' }, { seq: 1.5 }, { count: 'a b c' }, { remote: { x: 1 } }]) assert.throws(() => audit.append({ actor: 'a', action: 'scrub', meta }), /AUDIT_META/);
  assert.throws(() => audit.append({ actor: 'a', action: 'read_audio' }), { code: 'AUDIT_BAD_ACTION' }); assert.throws(() => audit.append({ actor: 'a', action: 'scrub', outcome: 'maybe' }), { code: 'AUDIT_BAD_OUTCOME' });
  assert.throws(() => audit.append({ actor: 'a', action: 'scrub', meta: { reason_code: 'ses-1' } }), { code: 'AUDIT_PLAINTEXT_IDENTIFIER' });
  assert.throws(() => new AuditLog({ salt: 'short', clock: new FakeClock() }), { code: 'AUDIT_SALT_REQUIRED' });
  assert.ok(!AUDIT_ACTIONS.has('read_audio') && !AUDIT_ACTIONS.has('export'));
  void w;
});
test('audit salts: different salt => different hashes (no cross-deployment linkage)', () => {
  const c = new FakeClock(), a = new AuditLog({ salt: 'salt-A-0123456789abc', clock: c }), b = new AuditLog({ salt: 'salt-B-0123456789abc', clock: c });
  assert.notEqual(a.append({ actor: 'u', action: 'scrub' }).actor_h, b.append({ actor: 'u', action: 'scrub' }).actor_h); void MemoryProvider;
});
