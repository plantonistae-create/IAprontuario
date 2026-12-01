// S9.1 offline tests: the REAL browser modules (nexa-audio-checkpoint-p0.js record API + nexa-capture-v516.js encrypted queue) under Node WebCrypto with an in-memory IndexedDB.
// Synthetic data only. No network. Run: node --test tests/nexa-s91-encrypted-queue.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { makeFakeIndexedDB } from './helpers/fake-idb.mjs';

const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b1';
const E1 = '11111111-1111-4111-8111-111111111111', E2 = '22222222-2222-4222-8222-222222222222';
const MARK = 'SINT-S91-MARKER-7f3a9c', MARK2 = 'LEGACY-S91-MARKER-55d1';
const sha = (s) => createHash('sha256').update(s).digest('hex');
const DBN = 'nexa-capture-queue-v516';
const SRC_VAULT = readFileSync(new URL('../nexa-audio-checkpoint-p0.js', import.meta.url), 'utf8'), SRC_CAP = readFileSync(new URL('../nexa-capture-v516.js', import.meta.url), 'utf8');

async function fresh({ fake = makeFakeIndexedDB(), withVault = true } = {}) {
  const win = { addEventListener() {}, dispatchEvent() {} };
  globalThis.window = win;
  globalThis.indexedDB = fake;
  globalThis.document = { addEventListener() {}, getElementById: () => null, documentElement: { dataset: {} }, visibilityState: 'hidden' };
  globalThis.navigator ??= {};
  // the served files are classic scripts (CommonJS to Node): evaluate their source afresh for every test so each gets its own closure state
  if (withVault) new Function(SRC_VAULT)();
  new Function(SRC_CAP)();
  return { fake, win, cap: win.nexaCaptureV516, vault: win.nexaAudioCheckpointP0 };
}
let owner = A;
const setOwner = (o) => { owner = o; };
const ownerFn = () => owner;
const enc = (rows) => JSON.stringify(rows);
const rowsOf = (fake) => [...fake.raw(DBN, 'enc').values()];
const hasText = (fake, s) => fake.dump(DBN).includes(s) || fake.dump('nexa-audio-checkpoint-p0').includes(s);
const stableT = (v) => (Array.isArray(v) ? '[' + v.map(stableT).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableT(v[k])).join(',') + '}' : JSON.stringify(v));
const u8hex = (u) => Buffer.from(u).toString('hex');

test('vault record API: roundtrip, AAD binding (owner/queue/id/seq), tamper, no key creation on decrypt', async () => {
  const { vault } = await fresh();
  const base = { ownerId: A, queue: 'capture-queue', recordId: 'r1', seq: 7 };
  await assert.rejects(vault.decryptRecord({ ...base, iv: new Uint8Array(12), ct: new Uint8Array(32) }), /AUDIO_KEY_MISSING/, 'decrypt never creates a key');
  const c = await vault.encryptRecord({ ...base, plaintext: 'texto clinico ' + MARK });
  assert.equal(c.v, 1); assert.equal(c.iv.length, 12);
  assert.ok(!u8hex(c.ct).includes(u8hex(Buffer.from(MARK))), 'marker not visible in ciphertext');
  assert.equal(new TextDecoder().decode(await vault.decryptRecord({ ...base, ...c })), 'texto clinico ' + MARK);
  for (const bad of [{ seq: 8 }, { recordId: 'r2' }, { queue: 'other-queue' }]) {
    await assert.rejects(vault.decryptRecord({ ...base, ...bad, ...c }), /./, 'AAD mismatch must fail: ' + JSON.stringify(bad));
  }
  await vault.encryptRecord({ ownerId: B, queue: 'capture-queue', recordId: 'x', seq: 1, plaintext: 'b' });   // B gets its own key
  await assert.rejects(vault.decryptRecord({ ...base, ownerId: B, ...c }), /./, 'a record of A is undecryptable with the key/AAD of B');
  const t = new Uint8Array(c.ct); t[3] ^= 1;
  await assert.rejects(vault.decryptRecord({ ...base, iv: c.iv, ct: t }), /./, 'one flipped bit is rejected');
  for (const bad of [{ ownerId: 'nope' }, { queue: 'BAD QUEUE' }, { recordId: 'a|b' }, { seq: -1 }, { seq: 1.5 }]) {
    await assert.rejects(vault.encryptRecord({ ...base, ...bad, plaintext: 'x' }), /./, 'invalid arg rejected ' + JSON.stringify(bad));
  }
});

test('queue: nothing clinical in plaintext at rest, only whitelisted clear metadata; owner isolation; export-side events() decrypts', async () => {
  const { fake, cap } = await fresh();
  setOwner(A); cap.localOnly(ownerFn);
  assert.equal(await cap.record('transcript_final', { text: 'Paciente com cefaleia ' + MARK, source: 'x' }, { encounterId: E1 }), true);
  assert.equal(await cap.record('radar', { event: 'answer', answer: 'resposta ' + MARK }, { encounterId: E1 }), true);
  assert.equal(await cap.record('clinical_fields', { fields: { hda: 'HDA ' + MARK } }, { encounterId: E2 }), true);
  assert.ok(!hasText(fake, MARK), 'marker must not appear in any raw IndexedDB value');
  assert.ok(!hasText(fake, 'cefaleia') && !hasText(fake, 'hda'), 'no clinical words or field names in clear');
  assert.ok(!hasText(fake, E1), 'encounter id is inside the ciphertext too');
  const rows = rowsOf(fake);
  assert.equal(rows.length, 3);
  for (const r of rows) {
    assert.deepEqual(Object.keys(r).sort(), ['attempts', 'ct', 'day', 'iv', 'kind', 'lastError', 'oh', 'rid', 'seq', 'size', 'v'], 'only whitelisted clear fields');
    assert.equal(r.oh, sha(A)); assert.match(r.day, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.deepEqual(rows.map((r) => r.seq).sort((a, b) => a - b), [1, 2, 3]);
  const ev = await cap.events(A);
  assert.equal(ev.length, 3); assert.equal(ev[0].payload.text, 'Paciente com cefaleia ' + MARK); assert.deepEqual(ev.map((e) => e.kind), ['transcript_final', 'radar', 'clinical_fields']);
  // isolation: B is the active owner now
  setOwner(B);
  assert.deepEqual(await cap.events(B), [], 'B sees nothing of A');
  await assert.rejects(cap.events(A), /CAPTURE_OWNER_NOT_ACTIVE/, 'A cannot be read while B is signed in');
  assert.equal(await cap.record('radar', { x: 'B-' + MARK2 }, { encounterId: E1 }), true);
  assert.equal((await cap.events(B)).length, 1);
  assert.deepEqual((await cap.pending()).map((p) => p.kind), ['radar']);
  setOwner(A); assert.equal((await cap.events(A)).length, 3, 'A still has exactly its own 3 records');
  assert.equal(await cap.record('radar', {}, { encounterId: E1 }) && (await cap.events(A)).length, 4);
  setOwner(null); assert.equal(await cap.record('radar', {}, { encounterId: E1 }), false, 'no owner => nothing queued'); assert.deepEqual(await cap.pending(), []);
});

test('tamper: rows moved between owners / ids / seq / kind are unreadable (counted, never deleted, never returned)', async () => {
  const { fake, cap } = await fresh();
  setOwner(A); cap.localOnly(ownerFn);
  await cap.record('transcript_final', { text: 'A ' + MARK }, { encounterId: E1 });
  await cap.record('radar', { text: 'A2 ' + MARK }, { encounterId: E1 });
  setOwner(B); await cap.record('radar', { text: 'B ' + MARK2 }, { encounterId: E2 });   // gives B a key too
  const raw = fake.raw(DBN, 'enc'), [r1, r2, rb] = [...raw.values()];
  // 1) copy A's record into B's identity (oh rewritten): different key -> authentication failure
  raw.set('stolen', { ...structuredClone(r1), rid: 'stolen', oh: sha(B) });
  assert.equal((await cap.events(B)).length, 1, 'stolen row is not returned to B'); assert.equal(cap.state().unreadableRecords, 1);
  raw.delete('stolen');
  // 2) swap record ids between two of A's rows; 3) change seq; 4) change clear kind
  setOwner(A);
  raw.set(r1.rid, { ...structuredClone(r1), ct: r2.ct, iv: r2.iv });          // r2 ciphertext under r1 id/seq
  assert.equal((await cap.events(A)).length, 1); assert.equal(cap.state().unreadableRecords, 1);
  raw.set(r1.rid, structuredClone(r1));
  raw.set(r2.rid, { ...structuredClone(r2), seq: 99 });
  assert.equal((await cap.events(A)).length, 1); assert.equal(cap.state().unreadableRecords, 1);
  raw.set(r2.rid, { ...structuredClone(r2), kind: 'provenance' });
  assert.equal((await cap.events(A)).length, 1); assert.equal(cap.state().unreadableRecords, 1);
  raw.set(r2.rid, structuredClone(r2));
  assert.equal((await cap.events(A)).length, 2); assert.equal(cap.state().unreadableRecords, 0, 'restoring the original makes everything readable again: nothing was deleted');
  assert.equal(raw.size, 3);
});

const legacyRow = (o, e, kind, payload, t, extra = {}) => ({ key: o + '|' + e, ownerId: o, encounterId: e, kind, payload, queuedAt: t, attempts: 0, ...extra });
const legacyFixture = () => [
  legacyRow(A, E1, 'transcript_final', { text: 'legado ' + MARK2 }, 1764590000000),
  legacyRow(A, E1, 'radar', { event: 'x', note: MARK2 }, 1764590001000, { attempts: 2, lastError: 'CAPTURE_APPEND_REFUSED_X' }),
  legacyRow(B, E2, 'clinical_fields', { fields: { hda: 'B ' + MARK2 } }, 1764590002000),
  legacyRow(A, E2, 'not_a_kind', { a: 1 }, 1764590003000),
  legacyRow(A, E2, 'physician_edit', { after_digest: 'd' }, 1764590004000),
];

test('legacy plaintext migration: copy -> verify -> mark; never deletes; idempotent; per owner; order preserved; explicit purge only', async () => {
  const fake = makeFakeIndexedDB(); fake.seedV1(DBN, legacyFixture());
  const { cap } = await fresh({ fake });
  assert.ok(fake.dump(DBN).includes(MARK2), 'fixture really is plaintext before migration');
  setOwner(A); cap.localOnly(ownerFn);
  const r1 = await cap.migrateLegacy();
  assert.deepEqual(r1, { migrated: 3, failed: 1 }, 'invalid-shape legacy row is flagged, not migrated, not deleted');
  const legacy = [...fake.raw(DBN, 'events').values()];
  assert.equal(legacy.length, 5, 'NO legacy row deleted');
  assert.equal(legacy.filter((l) => l.migrated).length, 3); assert.ok(legacy.find((l) => l.kind === 'not_a_kind').migrationError === 'invalid_shape');
  assert.ok(legacy.filter((l) => l.ownerId === B).every((l) => !l.migrated), "B's legacy rows untouched while A is active");
  const encRows = rowsOf(fake); assert.equal(encRows.length, 3);
  assert.ok(!JSON.stringify(encRows.map((r) => Object.assign({}, r, { iv: 0, ct: 0 }))).includes(MARK2));
  for (const l of legacy.filter((l) => l.migrated)) assert.equal(l.migrated.sha256, sha(stableT({ ownerId: l.ownerId, encounterId: l.encounterId, kind: l.kind, payload: l.payload, queuedAt: l.queuedAt })), 'migrated hash = hash of the original plaintext event');
  // idempotence
  const r2 = await cap.migrateLegacy(); assert.deepEqual(r2, { migrated: 0, failed: 0 }); assert.equal(rowsOf(fake).length, 3);
  const ev = await cap.events(A);
  assert.deepEqual(ev.map((e) => e.kind), ['transcript_final', 'radar', 'physician_edit'], 'each legacy event exactly once, in original order');
  assert.equal(ev[0].payload.text, 'legado ' + MARK2);
  assert.equal((await cap.pending()).find((p) => p.kind === 'radar').attempts, 2, 'attempt counters preserved');
  // new records come after migrated ones
  await cap.record('radar', { z: 1 }, { encounterId: E1 });
  const seqs = rowsOf(fake).map((r) => r.seq); assert.equal(Math.max(...seqs), seqs[seqs.length - 1]); assert.equal(new Set(seqs).size, seqs.length);
  assert.deepEqual((await cap.events(A)).map((e) => e.kind), ['transcript_final', 'radar', 'physician_edit', 'radar']);
  // purge: needs explicit confirm, never automatic
  await assert.rejects(cap.purgeLegacyPlaintext(), /LEGACY_PURGE_CONFIRM_REQUIRED/);
  await assert.rejects(cap.purgeLegacyPlaintext({ confirm: 'yes' }), /LEGACY_PURGE_CONFIRM_REQUIRED/);
  assert.equal(fake.raw(DBN, 'events').size, 5, 'still 5 after rejected purges and after all the automatic work');
  const p = await cap.purgeLegacyPlaintext({ confirm: true });
  assert.deepEqual(p, { purged: 3, keptUnverified: 0 });
  const left = [...fake.raw(DBN, 'events').values()];
  assert.equal(left.length, 2); assert.ok(left.every((l) => l.ownerId === B || l.migrationError), 'only migrated rows of the active owner were purged');
  assert.deepEqual((await cap.events(A)).map((e) => e.kind), ['transcript_final', 'radar', 'physician_edit', 'radar'], 'data still fully readable from the encrypted store after purge');
  // B later: own migration on its own session
  setOwner(B); assert.deepEqual(await cap.migrateLegacy(), { migrated: 1, failed: 0 });
  assert.equal((await cap.events(B))[0].payload.fields.hda, 'B ' + MARK2);
});

test('migration crash points and verification failure are safe (no duplicate, never marked unless decrypt==original)', async () => {
  const fake = makeFakeIndexedDB(); fake.seedV1(DBN, [legacyRow(A, E1, 'transcript_final', { text: MARK2 }, 1764590000000), legacyRow(A, E1, 'radar', { n: 1 }, 1764590001000)]);
  const { cap } = await fresh({ fake });
  setOwner(A); cap.localOnly(ownerFn);
  // crash after the encrypted copy of legacy #1 was written but BEFORE it was marked: simulate by failing the 'put' into events once
  let armed = true;
  fake.fail = (op, store) => (armed && op === 'put' && store === 'events' ? Object.assign(new Error('crash'), { name: 'AbortError' }) : null);
  await assert.rejects(cap.migrateLegacy(), /./);
  armed = false; fake.fail = null;
  assert.equal(rowsOf(fake).length, 1, 'copy exists, legacy unmarked');
  assert.equal([...fake.raw(DBN, 'events').values()].filter((l) => l.migrated).length, 0);
  assert.deepEqual(await cap.migrateLegacy(), { migrated: 2, failed: 0 }); assert.equal(rowsOf(fake).length, 2, 'resumed without duplicating the copy');
  assert.equal((await cap.events(A)).length, 2);
  // verification failure: a corrupted pre-existing copy must NOT result in a migrated mark, and purge must keep the legacy row
  const fake2 = makeFakeIndexedDB(); fake2.seedV1(DBN, [legacyRow(A, E1, 'transcript_final', { text: MARK2 }, 1764590000000)]);
  const c2 = await fresh({ fake: fake2 }); c2.cap.localOnly(ownerFn);
  assert.deepEqual(await c2.cap.migrateLegacy(), { migrated: 1, failed: 0 });
  const lg = [...fake2.raw(DBN, 'events').values()][0];
  const copy = fake2.raw(DBN, 'enc').get(lg.migrated.rid); copy.ct[5] ^= 1;   // corrupt the encrypted copy after the fact
  assert.deepEqual(await c2.cap.purgeLegacyPlaintext({ confirm: true }), { purged: 0, keptUnverified: 1 }, 'unverifiable copy => plaintext original is KEPT');
  assert.equal(fake2.raw(DBN, 'events').size, 1);
  // altered legacy payload after migration is also not purged (hash no longer equals the migrated hash)
  const fake3 = makeFakeIndexedDB(); fake3.seedV1(DBN, [legacyRow(A, E1, 'radar', { n: 1 }, 1764590000000)]);
  const c3 = await fresh({ fake: fake3 }); c3.cap.localOnly(ownerFn); await c3.cap.migrateLegacy();
  fake3.raw(DBN, 'events').get(1).payload = { n: 2 };
  assert.deepEqual(await c3.cap.purgeLegacyPlaintext({ confirm: true }), { purged: 0, keptUnverified: 1 });
});

test('fail CLOSED: quota/blocked/open failure/vault missing => record() returns false, never throws, flag set, no plaintext fallback; recovers', async () => {
  const { fake, cap, win } = await fresh();
  setOwner(A); cap.localOnly(ownerFn);
  const events = []; win.dispatchEvent = (e) => events.push(e.detail?.state); win.addEventListener = () => {};
  assert.equal(cap.captureStorageFailed, false);
  const warns = []; const w = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  try {
    fake.fail = (op, store) => (op === 'add' && store === 'enc' ? Object.assign(new Error('quota'), { name: 'QuotaExceededError' }) : null);
    assert.equal(await cap.record('radar', { t: MARK }, { encounterId: E1 }), false);
    assert.equal(cap.captureStorageFailed, true); assert.equal(cap.state().reason, 'QuotaExceededError');
    assert.equal(globalThis.document.documentElement.dataset.nexaCaptureStorageFailed, '1');
    assert.ok(warns.some((x) => /captureStorageFailed/.test(x)), 'visible in the console');
    assert.ok(!hasText(fake, MARK), 'failure never falls back to plaintext');
    await cap.record('radar', { t: MARK }, { encounterId: E1 }); assert.equal(warns.length, 1, 'warned once per failure episode, not per record');
    fake.fail = null;
    assert.equal(await cap.record('radar', { t: MARK }, { encounterId: E1 }), true); assert.equal(cap.captureStorageFailed, false, 'recovers on the next successful write');
    // IndexedDB blocked / unavailable: new instance, open fails
    const f2 = makeFakeIndexedDB(); f2.failOpen = () => Object.assign(new Error('blocked'), { name: 'SecurityError' });
    const i2 = await fresh({ fake: f2 }); i2.cap.localOnly(ownerFn);
    assert.equal(await i2.cap.record('radar', { t: MARK }, { encounterId: E1 }), false); assert.equal(i2.cap.captureStorageFailed, true);
    // vault module missing: cannot encrypt => nothing written
    const i3 = await fresh({ withVault: false }); i3.cap.localOnly(ownerFn);
    assert.equal(await i3.cap.record('radar', { t: MARK }, { encounterId: E1 }), false); assert.equal(i3.cap.state().reason, 'CAPTURE_VAULT_UNAVAILABLE'.replace(/[^A-Za-z0-9_]/g, ''));
    assert.ok(!hasText(i3.fake, MARK));
    assert.ok(events.includes('storage_failed'));
  } finally { console.warn = w; }
});

test('logout / account switch: lock() clears memory state and timers but deletes nothing; data returns for its owner', async () => {
  const { fake, cap } = await fresh();
  setOwner(A); cap.localOnly(ownerFn); await cap.record('radar', { t: MARK }, { encounterId: E1 });
  const before = enc(rowsOf(fake).map((r) => [r.rid, r.seq, u8hex(r.ct)]));
  cap.lock(); setOwner(null);
  assert.equal(await cap.record('radar', { t: MARK }, { encounterId: E1 }), false);
  assert.deepEqual(await cap.pending(), []); await assert.rejects(cap.events(A), /CAPTURE_OWNER_NOT_ACTIVE/);
  assert.equal(enc(rowsOf(fake).map((r) => [r.rid, r.seq, u8hex(r.ct)])), before, 'encrypted rows untouched by logout');
  setOwner(A); assert.equal((await cap.events(A)).length, 1);
  assert.equal(JSON.stringify(Object.keys(cap).sort()).includes('decrypted'), false);
});

test('real-transport mode still works on the encrypted queue: ordered send, readback, deletion only after verified sync; attempts kept in clear metadata', async () => {
  const { fake, cap } = await fresh();
  const chain = {}; let failNext = true;
  const transport = {
    append: async (e, k, p, s) => { if (failNext) throw new Error('NETWORK'); const c = (chain[e] ||= []); if (s !== c.length + 1) return { appended: false, reason: 'SEQUENCE_CONFLICT', next_seq: c.length + 1 }; c.push({ seq: s, kind: k, payload: structuredClone(p), record_digest: 'd' + s }); return { appended: true, seq: s, record_digest: 'd' + s }; },
    readChain: async (e) => structuredClone(chain[e] || []), verifyChain: async () => ({ valid: true }),
  };
  setOwner(A); cap.configure({ transport, owner: ownerFn });
  await cap.record('transcript_final', { text: MARK }, { encounterId: E1 }); await cap.record('radar', { t: 1 }, { encounterId: E1 });
  await cap.pump();
  const rows = rowsOf(fake); assert.equal(rows.length, 2); assert.ok(rows[0].attempts >= 1); assert.match(rows[0].lastError, /NETWORK/); assert.ok(!hasText(fake, MARK));
  failNext = false; await cap.pump();
  assert.equal(rowsOf(fake).length, 0, 'deleted only after readback');
  assert.deepEqual(chain[E1].map((r) => r.kind), ['transcript_final', 'radar']); assert.equal(chain[E1][0].payload.text, MARK);
  assert.equal(cap.configured(), true);
});

test('static: no network from the module, no plaintext put path, vault key not exported', async () => {
  const cap = readFileSync(new URL('../nexa-capture-v516.js', import.meta.url), 'utf8'), v = readFileSync(new URL('../nexa-audio-checkpoint-p0.js', import.meta.url), 'utf8');
  assert.doesNotMatch(cap, /\bfetch\(|XMLHttpRequest|sendBeacon/);
  assert.doesNotMatch(cap, /tx\(LEGACY,'readwrite',s=>\{s\.(add)/, 'legacy store is never written with new plaintext (only marked)');
  assert.doesNotMatch(v, /exportKey|extractable\s*[:=]\s*true/);
  assert.match(v, /generateKey\(\{name:'AES-GCM',length:256\},false,/, 'vault key stays non-extractable');
});

test('an unreadable local row or an empty queue is never advertised as a remote confirmation', async () => {
  const { fake, cap } = await fresh();
  const el = { hidden: true, dataset: {} };
  document.getElementById = () => el;
  let uploads = 0;
  const transport = { append: async () => { uploads++; }, readChain: async () => [], verifyChain: async () => ({ valid: true }) };
  setOwner(A);
  cap.configure({ transport, owner: ownerFn });
  try {
    await cap.pump();
    assert.notEqual(el.dataset.state,'synced');
    assert.equal(await cap.record('transcript_final',{text:MARK},{encounterId:E1}),true);
    const row = rowsOf(fake)[0];
    row.ct[0] ^= 1;
    await cap.pump();
    assert.equal(el.dataset.state,'attention');
    assert.equal(cap.state().unreadableRecords,1);
    assert.equal(uploads,0);
    assert.equal(rowsOf(fake).length,1);
  } finally { cap.configure(null); }
});

test('the capture banner identifies an oversized record that was not persisted', async () => {
  const { fake, cap } = await fresh();
  const el = { hidden: true, dataset: {} };
  document.getElementById = () => el;
  setOwner(A);
  cap.localOnly(ownerFn);
  try {
    assert.equal(await cap.record('radar', { text: MARK }, { encounterId: E1 }), true);
    assert.equal(await cap.record('transcript_final', { text: 'S'.repeat(200001) }, { encounterId: E1 }), false, 'the 200000-character limit is kept');
    assert.equal(rowsOf(fake).length, 1, 'already-confirmed data is kept and nothing partial is written');
    assert.equal(el.dataset.state, 'storage_failed', 'the refusal is surfaced, not left as local_only');
    assert.equal(cap.state().reason, 'CAPTURE_RECORD_TOO_LARGE');
  } finally { cap.configure(null); }
});
