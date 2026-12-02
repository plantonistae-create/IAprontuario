// S9.3 offline tests: the REAL nexa-local-seal-s93.js + nexa-encounter-autosave-v18.10.1.js (+ vault record API) under Node WebCrypto with an in-memory IndexedDB. Synthetic data only. No network.
// Run: node --test tests/nexa-s93-autosave-encryption.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeFakeIndexedDB } from './helpers/fake-idb.mjs';

const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b1';
const E1 = '11111111-1111-4111-8111-111111111111', E2 = '22222222-2222-4222-8222-222222222222', E3 = '33333333-3333-4333-8333-333333333333';
const M1 = 'SINT-S93-HDA-4c1d9e', M2 = 'SINT-S93-LEGACY-77aa21', M3 = 'SINT-S93-ARCHIVE-91bc03', M4 = 'SINT-S93-OTHER-55f0';
const SRC = ['nexa-audio-checkpoint-p0.js', 'nexa-local-seal-s93.js', 'nexa-encounter-autosave-v18.10.1.js'].map((f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const LEGACY_DB = 'nexa-encounter-autosave-v18101', ARC_LEGACY = 'nexa-encounter-conflict-archive-v1';
let owner = A, flag = true;

async function fresh({ fake = makeFakeIndexedDB(), keep = false } = {}) {
  const win = new EventTarget();
  win.nexaClinicalRuntime18121 = { getProfile: () => (owner ? { id: owner } : null), appConfig: { get localAtRestEncryption() { return flag; } } };
  globalThis.window = win; globalThis.indexedDB = fake;
  globalThis.document = { addEventListener() {}, querySelectorAll: () => [], getElementById: () => null, documentElement: { dataset: {} } };
  globalThis.addEventListener = () => {}; globalThis.CustomEvent ??= class { constructor(t, o) { this.type = t; this.detail = o?.detail; } };
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  if (!keep) { owner = A; flag = true; }
  for (const s of SRC) new Function(s)();
  return { fake, win, api: win.nexaEncounterAutosave18101, vault: win.nexaAudioCheckpointP0, seal: win.nexaLocalSealS93 };
}
const rec = (id, text, o = A, extra = {}) => ({ encounter_id: id, owner_user_id: o, fields: { hda: text }, encounter_state: 'draft', protocol_usage: [], processing_meta: { radar: { note: text } },
  created_at: '2026-01-01T00:00:00.000Z', last_client_saved_at: '2026-01-01T00:00:01.000Z', sync_state: 'pending', local_revision: 1, sync_version: 0, ...extra });
const dumpAll = (fake) => ['nexa-encounter-autosave-s93', 'nexa-encounter-conflict-archive-s93', 'nexa-audio-checkpoint-p0'].map((n) => fake.dump(n)).join('');
const encRows = (fake) => [...(fake.raw('nexa-encounter-autosave-s93', 'encounters')?.values() || [])];

test('seal: roundtrip, owner/queue/id/seq binding, no key creation on open, disabled by default', async () => {
  const { seal, vault } = await fresh();
  const base = { ownerId: A, queue: 'autosave-v18101', recordId: E1, seq: 3 };
  await assert.rejects(seal.open({ ...base, iv: new Uint8Array(12), ct: new Uint8Array(32) }), (e) => e.code === 'LOCAL_KEY_MISSING', 'open never creates a key');
  const c = await seal.seal({ ...base, value: { hda: M1 } });
  assert.deepEqual(await seal.open({ ...base, ...c }), { hda: M1 });
  for (const bad of [{ seq: 4 }, { recordId: E2 }, { queue: 'conflict-archive-v1' }, { ownerId: B }]) await assert.rejects(seal.open({ ...base, ...bad, ...c }), (e) => /^LOCAL_/.test(e.code), JSON.stringify(bad));
  const env = await seal.sealJson({ ...base, value: { a: M1 } });
  assert.ok(!JSON.stringify(env).includes(M1)); assert.deepEqual(await seal.openJson(base, env), { a: M1 });
  assert.ok(vault.encryptRecord);
  flag = false; assert.equal(seal.enabled(), false); flag = true;
});

test('put/get/all/comparePut: encrypted rows, clear metadata only, 0 plaintext in raw DBs, compare-and-put preserved', async () => {
  const { fake, api } = await fresh();
  await api.put(rec(E1, 'dor ' + M1));
  const raw = encRows(fake);
  assert.equal(raw.length, 1);
  assert.deepEqual(Object.keys(raw[0]).sort(), ['ct', 'enc_v', 'encounter_id', 'iv', 'last_client_saved_at', 'local_revision', 'owner_user_id', 'sync_state'].sort(), 'only ordering/ownership metadata in clear');
  assert.ok(!dumpAll(fake).includes(M1), 'no plaintext marker in any new DB');
  assert.ok(!fake.dump(LEGACY_DB).includes(M1), 'legacy plaintext DB was not written');
  const got = await api.get(E1); assert.equal(got.fields.hda, 'dor ' + M1);
  assert.equal((await api.all()).length, 1);
  // compare-and-put: accepted only if revision/saved_at/state unchanged
  const v2 = { ...got, local_revision: 2, last_client_saved_at: '2026-01-01T00:00:02.000Z', fields: { hda: 'v2 ' + M1 } };
  assert.equal(await api.comparePut(got, v2), true);
  assert.equal(await api.comparePut(got, { ...v2, local_revision: 3 }), false, 'stale expected is rejected');
  assert.equal((await api.get(E1)).local_revision, 2);
  assert.equal(await api.comparePut(rec(E2, 'x'), rec(E2, 'y')), false, 'missing row is rejected');
  assert.ok(!dumpAll(fake).includes(M1));
});

test('owner isolation: B never sees or decrypts A; forged owner label fails authentication', async () => {
  const { fake, api } = await fresh();
  await api.put(rec(E1, M1)); await api.put(rec(E2, M4, B));   // B's row written while owner is A (allowed in the store; ownership is enforced by readers)
  owner = B;
  assert.deepEqual((await api.all()).map((r) => r.encounter_id), [E2], 'B sees only its own row');
  const stub = await api.get(E1);
  assert.equal(stub.hidden_other_owner, true); assert.equal(stub.fields, undefined, 'A\'s content is not returned to B');
  // an attacker re-labels A's ciphertext as B's: B has a key now (created above), AAD/owner binding makes it undecryptable
  const row = fake.raw('nexa-encounter-autosave-s93', 'encounters').get(E1);
  fake.raw('nexa-encounter-autosave-s93', 'encounters').set(E1, { ...row, owner_user_id: B });
  await assert.rejects(api.get(E1), (e) => e.code === 'ENCOUNTER_RECORD_UNREADABLE');
  owner = A;
  assert.ok(!dumpAll(fake).includes(M1));
});

test('key loss: record flagged unreadable, never dropped, never overwritten, draft kept in memory, visible event', async () => {
  const { fake, api, win } = await fresh();
  await api.put(rec(E1, M1));
  const before = JSON.stringify([...fake.raw('nexa-encounter-autosave-s93', 'encounters').get(E1).ct]);
  fake.raw('nexa-audio-checkpoint-p0', 'keys').delete(A);   // the vault key is gone
  let evt = 0; win.addEventListener('nexa:encounter-local-unreadable', () => evt++);
  await assert.rejects(api.get(E1), (e) => e.code === 'ENCOUNTER_RECORD_UNREADABLE');
  assert.equal(evt, 1); assert.deepEqual(api.integrity().unreadable, [E1]);
  assert.deepEqual((await api.all()), [], 'listing skips it but does not delete it');
  await assert.rejects(api.put(rec(E1, 'EMPTY', A, { fields: {}, local_revision: 2 })), (e) => e.code === 'ENCOUNTER_RECORD_UNREADABLE');
  assert.equal(JSON.stringify([...fake.raw('nexa-encounter-autosave-s93', 'encounters').get(E1).ct]), before, 'ciphertext untouched (never overwritten with the new/empty record)');
  assert.equal(api.integrity().memoryDrafts, 1, 'the draft that could not be stored is held in memory');
  api.releaseMemory(); assert.equal(api.integrity().memoryDrafts, 0);
  // a NEW encounter still works (new key); the old one stays unreadable and intact
  await api.put(rec(E2, 'novo ' + M4)); assert.equal((await api.get(E2)).fields.hda, 'novo ' + M4);
  assert.equal(fake.raw('nexa-encounter-autosave-s93', 'encounters').size, 2);
});

test('storage failure fails closed (no plaintext fallback), previous durable row intact, draft in memory, retry succeeds', async () => {
  const { fake, api } = await fresh();
  await api.put(rec(E1, 'v1 ' + M1));
  fake.fail = (op, store) => (op === 'put' && store === 'encounters' ? Object.assign(new Error('quota'), { name: 'QuotaExceededError' }) : null);   // kill mid-write
  await assert.rejects(api.put(rec(E1, 'v2 ' + M1, A, { local_revision: 2 })));
  fake.fail = null;
  assert.equal((await api.get(E1)).fields.hda, 'v1 ' + M1, 'crash mid-write leaves the last durable version');
  assert.equal(api.integrity().memoryDrafts, 1);
  assert.ok(!fake.dump(LEGACY_DB).includes('v2 '), 'never downgraded to plaintext');
  await api.put(rec(E1, 'v2 ' + M1, A, { local_revision: 2 })); assert.equal(api.integrity().memoryDrafts, 0);
  assert.equal((await api.get(E1)).fields.hda, 'v2 ' + M1);
  // vault missing entirely: fail closed
  delete window.nexaLocalSealS93;
  await assert.rejects(api.put(rec(E3, M1)), (e) => e.code === 'LOCAL_AT_REST_UNAVAILABLE');
});

test('legacy migration: copy -> encrypt -> verify -> mark; legacy kept byte-identical; idempotent; purge only explicit and only verified', async () => {
  const f = await fresh(); const { fake, api } = f;
  flag = false;                                                    // previous build / flag off: plaintext legacy store
  await api.put(rec(E1, M2)); await api.put(rec(E2, 'dois ' + M2, A, { local_revision: 4 })); await api.put(rec(E3, M4, B));
  assert.ok(fake.dump(LEGACY_DB).includes(M2));
  const legacyBefore = fake.dump(LEGACY_DB);
  flag = true;
  const r1 = await api.migrateLegacy();
  assert.deepEqual(r1.autosave, { migrated: 2, exists: 0, failed: 0 });
  assert.equal(fake.dump(LEGACY_DB), legacyBefore, 'legacy plaintext NOT modified, NOT deleted by the migration');
  assert.ok(!dumpAll(fake).includes(M2), 'encrypted copies contain no plaintext');
  assert.ok(encRows(fake).every((r) => r.migrated_from_legacy === 1));
  assert.equal(encRows(fake).length, 2, 'B\'s legacy row is not migrated under A');
  const r2 = await api.migrateLegacy(); assert.deepEqual(r2.autosave, { migrated: 0, exists: 2, failed: 0 }, 'idempotent');
  assert.equal((await api.get(E2)).local_revision, 4);
  // purge: refused without explicit confirm
  await assert.rejects(api.purgeLegacyPlaintext(), (e) => e.code === 'PURGE_CONFIRM_REQUIRED');
  await assert.rejects(api.purgeLegacyPlaintext({ confirm: 'yes' }), (e) => e.code === 'PURGE_CONFIRM_REQUIRED');
  assert.equal(fake.dump(LEGACY_DB), legacyBefore);
  // tamper one encrypted copy: that legacy row must be KEPT
  const erows = fake.raw('nexa-encounter-autosave-s93', 'encounters'), e2 = erows.get(E2); const ct = new Uint8Array(e2.ct); ct[0] ^= 1; erows.set(E2, { ...e2, ct });
  const p = await api.purgeLegacyPlaintext({ confirm: true });
  assert.deepEqual(p.autosave, { deleted: 1, kept: 1 });
  assert.ok(!fake.raw(LEGACY_DB, 'encounters').has(E1), 'verified legacy row purged');
  assert.ok(fake.raw(LEGACY_DB, 'encounters').has(E2), 'unverified legacy row kept');
  assert.ok(fake.raw(LEGACY_DB, 'encounters').has(E3), 'other owner\'s row never touched');
});

test('migration on read: a legacy row is readable (and migrated) the moment it is opened; a failing vault never blocks reading it', async () => {
  const { fake, api } = await fresh();
  flag = false; await api.put(rec(E1, M2)); flag = true;
  assert.equal((await api.get(E1)).fields.hda, M2);
  assert.equal(encRows(fake).length, 1, 'copy created');
  flag = false; await api.put(rec(E2, M2)); flag = true;
  const keep = window.nexaAudioCheckpointP0; fake.fail = (op, st) => (op === 'add' && st === 'keys' ? new Error('no key') : null);
  assert.equal((await api.get(E2)).fields.hda, M2, 'still readable even though the encrypted copy could not be made');
  fake.fail = null; assert.ok(keep);
});

test('conflict archive: both full copies sealed before persist, readable only by owner, failure rejects, legacy archive migrated and kept', async () => {
  const { fake, api } = await fresh();
  // legacy plaintext archive rows (seeded as the old build wrote them)
  const d = await new Promise((ok) => { const r = indexedDB.open(ARC_LEGACY, 1); r.onupgradeneeded = () => r.result.createObjectStore('snapshots', { keyPath: 'backup_id' }); r.onsuccess = () => ok(r.result); });
  await new Promise((ok) => { const t = d.transaction('snapshots', 'readwrite'); t.objectStore('snapshots').put({ backup_id: 'old-1', owner_user_id: A, encounter_id: E2, archived_at: 'x', choice: 'local', local: { hda: M2 }, server: { hda: M2 } }); t.oncomplete = ok; });
  const local = rec(E1, 'local ' + M3), remote = { id: E1, fields: { hda: 'servidor ' + M3 }, sync_version: 3 };
  assert.equal(await api.archiveConflictCopies(local, remote, 'merge'), true);
  assert.ok(!dumpAll(fake).includes(M3));
  const rows = fake.raw('nexa-encounter-conflict-archive-s93', 'snapshots');
  assert.equal(rows.size, 1); assert.deepEqual(Object.keys([...rows.values()][0]).sort(), ['archived_at', 'backup_id', 'choice', 'ct', 'encounter_id', 'enc_v', 'iv', 'owner_user_id'].sort());
  let a = await api.archiveRows(A); assert.equal(a.rows.length, 2, 'one legacy plaintext + one sealed'); const sealed = a.rows.find((x) => x.encounter_id === E1); assert.equal(sealed.local.fields.hda, 'local ' + M3); assert.equal(sealed.server.fields.hda, 'servidor ' + M3);
  owner = B; assert.deepEqual(await api.archiveRows(A), { rows: [], unreadable: 0 }, 'B cannot read A\'s archive'); owner = A;
  fake.fail = (op, st) => (op === 'add' && st === 'snapshots' ? new Error('archive full') : null);
  await assert.rejects(api.archiveConflictCopies(local, remote, 'merge'));   // resolution would be refused
  fake.fail = null;
  const legacyBefore = fake.dump(ARC_LEGACY);
  const m = await api.migrateLegacy(); assert.deepEqual(m.archive, { migrated: 1, exists: 0, failed: 0 });
  assert.equal(fake.dump(ARC_LEGACY), legacyBefore, 'legacy archive untouched'); assert.ok(!fake.dump('nexa-encounter-conflict-archive-s93').includes(M2));
  a = await api.archiveRows(A); assert.equal(a.rows.length, 2, 'no duplicate for the migrated legacy row');
  const pr = await api.purgeLegacyPlaintext({ confirm: true }); assert.equal(pr.archive.deleted, 1);
  a = await api.archiveRows(A); assert.equal(a.rows.length, 2, 'content survives the purge through the encrypted copy');
});

test('flag OFF = previous behavior: plaintext legacy store only, no new database', async () => {
  const { fake, api } = await fresh(); flag = false;
  await api.put(rec(E1, M1));
  assert.ok(fake.dump(LEGACY_DB).includes(M1)); assert.ok(!fake.opens.some((o) => /s93/.test(o)));
  assert.equal((await api.get(E1)).fields.hda, M1);
  assert.equal(await api.comparePut(await api.get(E1), rec(E1, 'z', A, { local_revision: 2 })), true); assert.equal(await api.comparePut(rec(E1, 'q'), rec(E1, 'r', A, { local_revision: 3 })), false, 'legacy comparePut semantics unchanged');
  flag = true;
});

test('account switch / logout: no decrypted draft is retained in memory', async () => {
  const { api } = await fresh();
  await assert.rejects(api.put({ ...rec(E1, M1), owner_user_id: '' }), (e) => e.code === 'ENCOUNTER_RECORD_INVALID');
  assert.equal(api.integrity().memoryDrafts, 1); api.currentEncounterId(); owner = B; api.currentEncounterId(); assert.equal(api.integrity().memoryDrafts, 0, 'owner switch clears the in-memory drafts'); owner = A;
});

test('sealedStore (audit outbox): sealed rows in a new DB, legacy kept, owner isolation, unreadable never overwritten, migration + explicit purge', async () => {
  const { fake, seal } = await fresh();
  const legacyOpen = () => seal.openAux('legacy-outbox', 'items', 'idempotency_key', []);
  const ss = seal.sealedStore({ encDb: 'sealed-outbox', store: 'items', keyPath: 'idempotency_key', queue: 'audit-outbox-v18919', owner: () => owner, clear: (r) => ({ state: String(r.state || '') }), legacyOpen, legacyStore: 'items' });
  const K1 = E1 + ':final-v1', K2 = E2 + ':final-v1', K3 = E3 + ':final-v1';
  await seal.auxTx(legacyOpen, 'items', 'readwrite', (s) => { s.put({ idempotency_key: K1, owner_user_id: A, state: 'queued', fields: { hda: M2 } }); s.put({ idempotency_key: K3, owner_user_id: B, state: 'queued', fields: { hda: M4 } }); });
  const legacyDump = fake.dump('legacy-outbox');
  assert.equal((await ss.get(K1)).fields.hda, M2);
  assert.equal(fake.dump('legacy-outbox'), legacyDump, 'legacy untouched');
  assert.ok(!fake.dump('sealed-outbox').includes(M2), 'sealed copy has no plaintext');
  await ss.put({ idempotency_key: K2, owner_user_id: A, state: 'sending', fields: { hda: M1 } });
  assert.ok(!fake.dump('sealed-outbox').includes(M1));
  assert.deepEqual((await ss.all()).map((r) => r.idempotency_key).sort(), [K1, K2].sort());
  owner = B;
  assert.deepEqual((await ss.all()).map((r) => r.idempotency_key), [K3], 'B sees only B');
  const stub = await ss.get(K1); assert.equal(stub.hidden_other_owner, true); assert.equal(stub.state, 'queued'); assert.equal(stub.fields, undefined);
  owner = A;
  fake.raw('nexa-audio-checkpoint-p0', 'keys').delete(A);
  await assert.rejects(ss.get(K2), (e) => e.code === 'LOCAL_RECORD_UNREADABLE');
  const ct = JSON.stringify([...fake.raw('sealed-outbox', 'items').get(K2).ct]);
  await assert.rejects(ss.put({ idempotency_key: K2, owner_user_id: A, state: 'queued', fields: {} }), (e) => e.code === 'LOCAL_RECORD_UNREADABLE');
  assert.equal(JSON.stringify([...fake.raw('sealed-outbox', 'items').get(K2).ct]), ct, 'never overwritten');
  assert.deepEqual(ss.integrity().unreadable, [K2]);
  assert.equal(fake.raw('sealed-outbox', 'items').size, 3, 'nothing dropped (A: K1+K2, B: K3 migrated on B\'s own read)');
  await assert.rejects(ss.purgeLegacy({}), (e) => e.code === 'PURGE_CONFIRM_REQUIRED');
  assert.deepEqual(await ss.purgeLegacy({ confirm: true }), { deleted: 0, kept: 1 }, 'legacy kept: its encrypted copy is unreadable now');
  assert.equal(fake.dump('legacy-outbox'), legacyDump);
});

// Regression (S9.3 combined fix): a server ack that lands while a NEWER local revision is being sealed must not be overwritten by that revision (lost ack => spurious SERVER_VERSION_CONFLICT forever,
// no nexa:encounter-synced, so physician edits/reviews were never captured). Deterministic: the seal of revision 2 is held while the sync of revision 1 completes.
function fakeServer() {
  const rows = new Map();
  const q = () => ({ _f: {}, select() { return this; }, eq(k, v) { this._f[k] = v; return this; },
    async maybeSingle() { const r = rows.get(this._f.id); return { data: r ? { sync_version: r.sync_version, encounter_state: r.encounter_state } : null, error: null }; },
    async single() { return this._r; }, update() { return this; }, insert(p) { const r = { ...p, sync_version: 1, updated_at: new Date().toISOString() }; rows.set(p.id, r); this._r = { data: r, error: null }; return this; } });
  return { from: () => q(), auth: {} };
}
test('preserve racing a sync ack: the ack (sync_version) survives, no spurious conflict', async () => {
  const { win, api } = await fresh();
  win.nexaClinicalSupabase18101 = fakeServer();
  const r1 = rec(E1, 'dor ' + M1, A, { sync_state: 'pending', local_revision: 1, sync_version: 0 });
  await api.put(r1);
  const proto = Object.getPrototypeOf(globalThis.crypto.subtle), origEnc = proto.encrypt; let release, held = false; const gate = new Promise((r) => { release = r; });
  proto.encrypt = async function (...a) { if (!held) { held = true; await gate; } return origEnc.apply(this, a); };   // holds the FIRST encryption after arming = the seal of revision 2
  win.collect = () => ({ hda: 'dor ' + M1 + ' editado ' + M2 });
  api.setActiveId(E1);
  const preserving = api.preserve('input', { sync: false });
  for (let i = 0; i < 200 && !held; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(held, true, 'revision 2 is being sealed');
  const res = await api.syncOne(r1);   // the server acknowledges revision 1 while revision 2 is still being written
  assert.equal(res.sent, true, 'ack received');
  release(); proto.encrypt = origEnc;
  const rec2 = await preserving;
  const final = await api.get(E1);
  assert.equal(final.local_revision, 2);
  assert.equal(final.fields.hda, 'dor ' + M1 + ' editado ' + M2, 'the physician edit is kept');
  assert.equal(final.sync_version, 1, 'the server ack was not lost');
  assert.equal(final.sync_state, 'pending', 'revision 2 is pending, NOT conflict');
  assert.equal(rec2.sync_state, 'pending');
});

// V5.29 invariant: at-rest sealing applies ONLY while the vault pilot is active (window.nexaLocalAtRestActive). Non-pilot users: previous plaintext flow, no vault database/key, no new database.
// Pilot lost later: rows already sealed stay readable and are updated sealed; nothing is deleted.
test('pilot gate: inactive = previous flow (no vault DB, no sealed DB); active -> inactive keeps sealed rows readable', async () => {
  let active = false;
  const { fake, win, api } = await fresh();
  win.nexaClinicalRuntime18121.appConfig = { localAtRestEncryption: true };
  win.nexaLocalAtRestActive = () => active;
  await api.put(rec(E1, 'plain ' + M1));
  assert.equal(api.atRestEnabled(), false);
  assert.ok(fake.dump(LEGACY_DB).includes(M1), 'non-pilot: legacy plaintext store, as before');
  const names = async () => (await fake.databases()).map((d) => d.name);
  assert.deepEqual((await names()).filter((n) => /s93|audio-checkpoint/.test(n)), [], 'no sealed DB and no vault DB/key were created');
  assert.equal((await api.get(E1)).fields.hda, 'plain ' + M1);
  assert.equal((await api.all()).length, 1);
  assert.deepEqual((await names()).filter((n) => /s93|audio-checkpoint/.test(n)), [], 'reads create nothing either');
  active = true;   // pilot becomes active: new writes and migration are sealed
  await api.put(rec(E2, 'sealed ' + M3));
  assert.ok(!dumpAll(fake).includes(M3), 'pilot: sealed');
  assert.equal((await api.all()).length, 2);
  active = false;  // pilot lost: sealed rows stay readable, legacy rows too, nothing deleted
  const got = await api.get(E2); assert.equal(got.fields.hda, 'sealed ' + M3);
  assert.deepEqual((await api.all()).map((r) => r.encounter_id).sort(), [E1, E2].sort());
  const v2 = { ...got, local_revision: 2, last_client_saved_at: '2026-01-01T00:00:09.000Z', fields: { hda: 'v2 ' + M3 } };
  assert.equal(await api.comparePut(got, v2), true);
  assert.ok(!dumpAll(fake).includes('v2 ' + M3), 'an already-sealed record keeps being written sealed');
  assert.equal((await api.get(E2)).local_revision, 2);
  assert.ok(fake.dump(LEGACY_DB).includes(M1), 'legacy rows never deleted');
});
