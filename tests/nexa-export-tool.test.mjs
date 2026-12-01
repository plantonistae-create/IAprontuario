// S9.0 offline tests of the encrypted export: the REAL browser module (nexa-local-export-s90.js, run under Node WebCrypto with local stubs of the page's stores)
// produces the package; scripts/nexa-export-tool.mjs verifies/imports it independently. Synthetic data only. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync, createCipheriv, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, statSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canonical } from '../preservation/util.mjs';
import * as tool from '../scripts/nexa-export-tool.mjs';

const TOOL = fileURLToPath(new URL('../scripts/nexa-export-tool.mjs', import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const A = 'aaaaaaaa-0000-4000-8000-0000000000a1', B = 'bbbbbbbb-0000-4000-8000-0000000000b1';
const E1 = '11111111-1111-4111-8111-111111111111', E2 = '22222222-2222-4222-8222-222222222222', EB = '33333333-3333-4333-8333-333333333333';
const S1 = '44444444-4444-4444-8444-444444444441', S2 = '44444444-4444-4444-8444-444444444442', SB = '44444444-4444-4444-8444-444444444443';
const MARK = 'SINT-MARK-HDA-9d41';   // synthetic marker that must NEVER appear in tool output

// ---- stubs of the page (read-only sources) ----
const win = globalThis.window = { };
let profile = A;
const store = { rows: [], sessions: [], events: [] };
win.nexaClinicalRuntime18121 = { getProfile: () => ({ id: profile }), appConfig: { appVersion: '3.7.1-test', vaultTimesliceMs: 10000 } };
win.nexaEncounterAutosave18101 = { all: async () => structuredClone(store.rows) };   // deliberately returns EVERYBODY's rows: owner scoping must come from the module
win.nexaAudioCheckpointP0 = {
  listOwned: async (o) => store.sessions.filter((s) => s.ownerId === o).map((s) => ({ encounterId: s.encounterId, sessionId: s.sessionId, createdAt: s.createdAt, finalized: s.finalized, chunkCount: s.finalized ? s.chunks.length : null })),
  chunkBuffers: async ({ ownerId, sessionId }) => { const s = store.sessions.find((x) => x.sessionId === sessionId); if (!s || s.ownerId !== ownerId) throw new Error('AUDIO_SESSION_NOT_OWNED'); if (s.fail) throw new Error(s.fail); return { buffers: s.chunks.map((c) => c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength)), mime: 'audio/webm;codecs=opus', finalized: s.finalized }; },
};
win.nexaCaptureV516 = { events: async () => structuredClone(store.events) };
await import('../nexa-local-export-s90.js');
const exp = win.nexaLocalExportS90;

const fieldsOf = (m) => ({ queixa_principal: 'Cefaleia', hda: 'HDA ' + m, antecedentes: 'Sem antecedentes', comorbidades: 'Nega', medicacoes: 'Nega', alergias: 'Nega alergias', exame_fisico: 'Exame ' + m, hipotese_diagnostica: 'Cefaleia a esclarecer', conduta: 'Retorno', _include_hipotese: true });
const row = (owner, enc, m, extra = {}) => ({ encounter_id: enc, owner_user_id: owner, fields: fieldsOf(m), encounter_state: 'ready_for_audit', sync_state: 'synced', created_at: '2026-12-01T10:00:00.000Z', last_client_saved_at: '2026-12-01T10:20:00.000Z', consent_recorded_at: '2026-12-01T10:00:05.000Z', local_revision: 4, sync_version: 2,
  processing_meta: { provider: 'test', model: 'synthetic', appVersion: '3.7.1-test', pipelineVersion: 'p1', stages: ['a'], originalNexaFields: { ...fieldsOf('orig-' + m), hda: 'HDA original IA' }, encounter_autosave: { radar: { items: [{ id: 'q1', question: 'Febre?' }], ledger: { q1: { action: 'answered', value: 'nao' } } } } }, ...extra });
const chunk = (n, seed) => new Uint8Array(Array.from({ length: n }, (_, i) => (i * 7 + seed) & 255));
const sess = (owner, enc, sid, n, fin, extra = {}) => ({ ownerId: owner, encounterId: enc, sessionId: sid, createdAt: '2026-12-01T10:00:01.000Z', finalized: fin, chunks: Array.from({ length: n }, (_, i) => chunk(48, i + sid.charCodeAt(35))), ...extra });
const ev = (owner, enc, kind, payload, t = 1) => ({ ownerId: owner, encounterId: enc, kind, payload, queuedAt: t });
const full = () => {
  store.rows = [row(A, E1, MARK), row(B, EB, 'OTHER-OWNER-B')];
  store.sessions = [sess(A, E1, S1, 3, true), sess(B, EB, SB, 2, true)];
  store.events = [ev(A, E1, 'transcript_final', { text: 'Paciente refere cefaleia ' + MARK, source: 'server_transcription', text_digest: sha('x') }), ev(A, E1, 'radar', { event: 'suggestion_displayed', suggestion_id: 'q1' }), ev(B, EB, 'transcript_final', { text: 'B ONLY' })];
};
const priv = () => { const d = mkdtempSync(join(tmpdir(), 'nexa-s90-')); const k = tool.keygen(); const kf = join(d, 'owner.key'); tool.writePrivateKeyFile(kf, k.privateJson); return { d, kf, pub: k.publicKey, k }; };
const build = async (o = {}) => exp.build({ ownerId: A, includeAudio: true, ...o });
const importLab = (bytes, creds, out) => tool.importPackage(bytes, creds, out, { syntheticLab: true });
const stripReport = (r) => { const { _internal, ...x } = r; return x; };

test('round trip (ECIES): build -> verify -> every hash checked; only the signed-in owner is exported', async () => {
  full(); const { kf, pub } = priv(); const r = await build({ recipientPublicKey: pub });
  assert.equal(r.summary.encounters, 1); assert.equal(r.summary.audio_chunks, 3);
  const v = tool.verifyBuffer(Buffer.from(r.bytes), { keyFile: kf });
  assert.equal(v.integrity, 'ok', JSON.stringify(v.errors)); assert.equal(v.counts.audio_chunks, 3); assert.equal(v.chain_head, r.summary.chain_head);
  const d = tool.decrypt(Buffer.from(r.bytes), { keyFile: kf }), body = JSON.parse(d.plain[0]);
  const text = JSON.stringify(body); assert.ok(!text.includes('OTHER-OWNER-B') && !text.includes('B ONLY'), 'owner B data must not be in A\'s package');
  const rec = body.records[0]; assert.equal(rec.trainingAuthorized, false); assert.equal(rec.trainingEligibility.status, 'not_assessed'); assert.equal(rec.authorization.trainingAuthorized, false);
  assert.equal(rec.structured_fields.fields_sha256, sha(canonical(fieldsOf(MARK)))); assert.equal(rec.ai_output_original.status, 'present'); assert.equal(rec.physician_correction.status, 'present'); assert.ok(rec.physician_correction.changed_keys.includes('hda'));
  assert.equal(rec.transcript.original.status, 'present'); assert.equal(rec.radar.snapshot.status, 'present'); assert.equal(rec.radar.events.status, 'present'); assert.equal(rec.provenance.model, 'synthetic');
  assert.equal(rec.transcript.revised.status, 'none_recorded');
  // audio chunk hashes are those of the original plaintext chunks, in order
  assert.deepEqual(body.manifest.audio[0].chunks.map((c) => c.sha256), store.sessions[0].chunks.map((c) => sha(c)));
});
test('owner scoping: A cannot export B (profile is A), and B signed in exports only B', async () => {
  full(); const { kf, pub } = priv();
  await assert.rejects(() => exp.build({ ownerId: B, recipientPublicKey: pub, includeAudio: true }), (e) => e.code === 'EXPORT_OWNER_NOT_SIGNED_IN');
  profile = B; try { const r = await exp.build({ ownerId: B, recipientPublicKey: pub, includeAudio: true }); const body = JSON.parse(tool.decrypt(Buffer.from(r.bytes), { keyFile: kf }).plain[0]);
    assert.deepEqual(body.records.map((x) => x.encounter_id), [EB]); assert.ok(!JSON.stringify(body).includes(MARK)); assert.equal(body.manifest.audio.length, 1); } finally { profile = A; }
});
test('passphrase mode round trip; wrong passphrase and short passphrase are refused; KDF downgrade is refused', async () => {
  full(); const r = await build({ passphrase: 'correct horse battery staple' }); const dir = mkdtempSync(join(tmpdir(), 'nexa-s90-'));
  assert.equal(tool.verifyBuffer(Buffer.from(r.bytes), { passphrase: 'correct horse battery staple' }).integrity, 'ok');
  assert.throws(() => tool.verifyBuffer(Buffer.from(r.bytes), { passphrase: 'wrong passphrase value' }), (e) => e.code === 'WRONG_KEY');
  assert.throws(() => tool.verifyBuffer(Buffer.from(r.bytes), {}), (e) => e.code === 'KEY_REQUIRED');
  await assert.rejects(() => build({ passphrase: 'short' }), (e) => e.code === 'EXPORT_PASSPHRASE_TOO_SHORT');
  await assert.rejects(() => build({ passphrase: 'x'.repeat(20), recipientPublicKey: priv().pub }), (e) => e.code === 'EXPORT_EXACTLY_ONE_KEY_MODE_REQUIRED');
  await assert.rejects(() => build({}), (e) => e.code === 'EXPORT_EXACTLY_ONE_KEY_MODE_REQUIRED');
  const h = JSON.parse(tool.parse(Buffer.from(r.bytes)).hdrBytes.toString()); assert.ok(h.kdf.iterations >= 600000);
  const forged = forge(Buffer.from(r.bytes), { passphrase: 'correct horse battery staple', hdr: (x) => { x.kdf.iterations = 1000; } });
  assert.throws(() => tool.verifyBuffer(forged, { passphrase: 'correct horse battery staple' }), (e) => e.code === 'KDF_DOWNGRADE'); rmSync(dir, { recursive: true });
});
test('wrong private key is rejected before any decryption', async () => {
  full(); const a = priv(), other = priv(); const r = await build({ recipientPublicKey: a.pub });
  assert.throws(() => tool.verifyBuffer(Buffer.from(r.bytes), { keyFile: other.kf }), (e) => e.code === 'WRONG_KEY');
  assert.throws(() => tool.verifyBuffer(Buffer.from(r.bytes), { keyFile: join(a.d, 'nope') }), (e) => e.code === 'KEY_FILE_INVALID');
});
test('a malformed recipient public key is refused before reading any data', async () => {
  full(); for (const bad of ['', 'nexapub1-AAAA', 'ssh-rsa AAAA', 'nexapub1-' + 'A'.repeat(130)]) await assert.rejects(() => build({ recipientPublicKey: bad || ' ' }), (e) => /EXPORT_(RECIPIENT_KEY_INVALID|EXACTLY_ONE)/.test(e.code));
});
test('TAMPER: flipping ANY single byte of the file is detected (exhaustive sweep)', async () => {
  store.rows = [row(A, E1, 'tiny', { processing_meta: {} })]; store.rows[0].fields = { hda: 'x', conduta: 'y' }; store.sessions = [sess(A, E1, S1, 2, true)]; store.events = [];
  const { kf, pub } = priv(); const r = await build({ recipientPublicKey: pub }), good = Buffer.from(r.bytes); let undetected = [];
  assert.equal(tool.verifyBuffer(good, { keyFile: kf }).integrity, 'ok');
  for (let i = 0; i < good.length; i++) { const bad = Buffer.from(good); bad[i] ^= 0x01; let caught = false; try { caught = tool.verifyBuffer(bad, { keyFile: kf }).integrity !== 'ok'; } catch { caught = true; } if (!caught) undetected.push(i); }
  assert.deepEqual(undetected, [], 'undetected offsets of ' + good.length);
  console.log('# tamper sweep: ' + good.length + ' byte offsets, all rejected');
});
test('TRUNCATION at every length, trailing bytes, reordered/dropped segments are rejected', async () => {
  full(); const { kf, pub } = priv(); const r = await build({ recipientPublicKey: pub }), good = Buffer.from(r.bytes);
  const reject = (b) => { try { return tool.verifyBuffer(b, { keyFile: kf }).integrity !== 'ok'; } catch { return true; } };
  let n = 0; for (let len = 0; len < good.length; len += (len < 400 || len > good.length - 400) ? 1 : 37) { assert.ok(reject(good.subarray(0, len)), 'truncated at ' + len); n++; }
  assert.ok(reject(Buffer.concat([good, Buffer.from([0])])), 'trailing byte');
  const p = tool.parse(good), start = 12 + p.hdrBytes.length, lens = p.header.segment_lengths;   // swap two audio segments of equal length (reorder)
  const offs = lens.reduce((a, l) => (a.push(a[a.length - 1] + l), a), [start]);
  const j = lens.findIndex((y, k) => k > 1 && y === lens[1]);
  if (j > 1) { const sw = Buffer.from(good); good.copy(sw, offs[1], offs[j], offs[j] + lens[j]); good.copy(sw, offs[j], offs[1], offs[1] + lens[1]); assert.ok(reject(sw), 'segment reorder'); }
  const dropped = Buffer.concat([good.subarray(0, offs[lens.length - 1]), good.subarray(offs[lens.length])]); assert.ok(reject(dropped), 'dropped last segment');
  console.log('# truncation sweep: ' + n + ' lengths rejected; reorder/dropped/trailing rejected');
});
test('INCOMPLETE data is flagged, never invented: unfinished recording, missing transcript/AI output/vault failure', async () => {
  store.rows = [row(A, E1, MARK), { ...row(A, E2, 'second'), processing_meta: {} }];
  store.sessions = [sess(A, E1, S1, 3, false), sess(A, E2, S2, 2, true, { fail: 'AUDIO_CHUNK_GAP_OR_SCOPE_MISMATCH' })]; store.events = [];
  const { kf, pub } = priv(); const r = await build({ recipientPublicKey: pub }); const v = tool.verifyBuffer(Buffer.from(r.bytes), { keyFile: kf });
  assert.equal(v.integrity, 'ok'); assert.equal(v.completeness, 'incomplete'); const items = v.incomplete.map((x) => x.item + ':' + x.status);
  for (const want of ['transcript.original:missing', 'audio.session:' + S1 + ':partial', 'audio.session:' + S2 + ':missing', 'ai_output_original:missing', 'audio:partial', 'audio:missing']) assert.ok(items.includes(want), want + ' in ' + items.join(' | '));
  const body = JSON.parse(tool.decrypt(Buffer.from(r.bytes), { keyFile: kf }).plain[0]); const a1 = body.manifest.audio.find((a) => a.session_id === S1);
  assert.equal(a1.finalized, false); assert.equal(a1.expected_chunks, null); assert.equal(a1.included_chunks, 3); assert.match(a1.reason, /not_finalized/);
  assert.equal(body.records.find((x) => x.encounter_id === E1).transcript.original.reason, 'final_transcript_not_captured');
  assert.match(body.manifest.audio.find((a) => a.session_id === S2).reason, /^vault_read_failed:AUDIO_CHUNK_GAP/);
  // capture queue unavailable => explicit reason (not 'none recorded')
  const keep = win.nexaCaptureV516; win.nexaCaptureV516 = undefined; try { const r2 = await build({ recipientPublicKey: pub }), b2 = JSON.parse(tool.decrypt(Buffer.from(r2.bytes), { keyFile: kf }).plain[0]); assert.equal(b2.records[0].transcript.original.reason, 'capture_queue_unavailable'); assert.equal(b2.records[0].radar.events.status, 'missing'); } finally { win.nexaCaptureV516 = keep; }
});
test('semantic forgery (valid encryption, inconsistent content) is caught: hidden incomplete, bad chain, wrong owner, training flag, chunk swap', async () => {
  full(); store.sessions[0].finalized = false; const { kf, pub } = priv(); const pass = 'forge forge forge forge'; const r = await build({ passphrase: pass }), good = Buffer.from(r.bytes), c = { passphrase: pass };
  const mut = (fn) => forge(good, { passphrase: pass, body: fn }), code = (b) => tool.verifyBuffer(b, c).errors.map((e) => e.code);
  assert.ok(code(forge(good, { passphrase: pass, body: (x) => { x.manifest.incomplete = []; x.manifest.counts.incomplete = 0; }, hdr: (h) => { h.counts.incomplete = 0; } })).includes('INCOMPLETE_NOT_DECLARED'));
  assert.ok(code(mut((x) => { x.manifest.chain.head = '0'.repeat(64); })).includes('CHAIN_HEAD_MISMATCH'));
  assert.ok(code(mut((x) => { x.records[0].owner_id = B; })).includes('RECORD_OWNER_MISMATCH'));
  assert.ok(code(mut((x) => { x.records[0].trainingAuthorized = true; })).includes('POLICY_TRAINING_FIELDS'));
  assert.ok(code(mut((x) => { x.records[0].structured_fields.fields_all.hda = 'edited'; })).includes('FIELDS_HASH_MISMATCH'));
  assert.ok(code(mut((x) => { x.manifest.audio[0].chunks[0].sha256 = '0'.repeat(64); })).includes('AUDIO_CHUNK_HASH_MISMATCH'));
  assert.ok(code(mut((x) => { x.manifest.audio[0].status = 'present'; })).includes('AUDIO_STATUS_INCONSISTENT'));
});
test('import is idempotent: re-import never duplicates; a later export merges (no duplicate objects, versions kept)', async () => {
  full(); const { kf, pub } = priv(); const out = mkdtempSync(join(tmpdir(), 'nexa-s90-out-')); const base = store.sessions[0]; store.sessions[0] = { ...base, finalized: false, chunks: base.chunks.slice(0, 2) };
  const r1 = Buffer.from((await build({ recipientPublicKey: pub })).bytes), i1 = importLab(r1, { keyFile: kf }, out);
  assert.equal(i1.status, 'imported'); assert.equal(i1.new_records, 1); assert.equal(i1.new_chunks, 2); assert.equal(i1.completeness, 'incomplete');
  const snap = () => tree(out); const before = snap();
  const again = importLab(r1, { keyFile: kf }, out); assert.equal(again.status, 'already_imported'); assert.equal(again.new_records + again.new_chunks, 0); assert.deepEqual(snap(), before, 'tree unchanged by re-import');
  // physician finishes the recording and edits the note: second export
  store.sessions[0] = base; store.rows[0] = row(A, E1, MARK + '-edited');
  const r2 = Buffer.from((await build({ recipientPublicKey: pub })).bytes), i2 = importLab(r2, { keyFile: kf }, out);
  assert.equal(i2.status, 'imported'); assert.equal(i2.new_chunks, 1, 'only the missing chunk is new'); assert.equal(i2.existing_chunks, 2); assert.equal(i2.new_records, 1);
  const idx = JSON.parse(readFileSync(join(i2.root, 'index.json'))); assert.equal(idx.encounters[E1].versions.length, 2); assert.equal(idx.encounters[E1].audio[S1].chunks.length, 3);
  assert.ok(existsSync(join(i2.root, 'audio', S1 + '.webm')) && !existsSync(join(i2.root, 'audio', S1 + '.webm.partial')), 'assembled complete audio replaced the partial');
  assert.equal(importLab(r2, { keyFile: kf }, out).status, 'already_imported');
  // tampered package is never imported (no writes)
  const bad = Buffer.from(r2); bad[bad.length - 5] ^= 1; const t0 = snap(); assert.throws(() => importLab(bad, { keyFile: kf }, out)); assert.deepEqual(snap(), t0);
  // another owner's export goes to a separate owner folder, never mixed
  profile = B; try { const rb = Buffer.from((await exp.build({ ownerId: B, recipientPublicKey: pub, includeAudio: true })).bytes), ib = importLab(rb, { keyFile: kf }, out); assert.notEqual(ib.root, i2.root); assert.equal(readdirSync(out).length, 2); } finally { profile = A; }
  rmSync(out, { recursive: true });
});
test('compare: an import matches independently computed source hashes; any difference is reported', async () => {
  full(); const { kf, pub } = priv(); const out = mkdtempSync(join(tmpdir(), 'nexa-s90-out-')); const r = Buffer.from((await build({ recipientPublicKey: pub })).bytes); importLab(r, { keyFile: kf }, out);
  const src = { owner_ref: sha(A), encounters: { [E1]: { fields_sha256: sha(canonical(fieldsOf(MARK))), audio: { [S1]: store.sessions[0].chunks.map((c) => sha(c)) } } } };
  const ok = tool.compareImport(out, src); assert.equal(ok.ok, true); assert.equal(ok.results[0].fields, 'MATCH_LATEST'); assert.deepEqual(Object.values(ok.results[0].audio), ['MATCH']);
  const bad = structuredClone(src); bad.encounters[E1].audio[S1][1] = '0'.repeat(64); assert.equal(tool.compareImport(out, bad).ok, false);
  const bad2 = structuredClone(src); bad2.encounters[E1].fields_sha256 = '1'.repeat(64); assert.equal(tool.compareImport(out, bad2).ok, false);
  const pre = structuredClone(src); pre.encounters[E1].audio[S1].push('2'.repeat(64)); assert.equal(tool.compareImport(out, pre).ok, false); assert.equal(tool.compareImport(out, pre, { allowPrefix: true }).ok, true);
  assert.throws(() => tool.compareImport(out, { ...src, owner_ref: sha(B) }), (e) => e.code === 'OWNER_MISMATCH'); rmSync(out, { recursive: true });
});
test('CLI: keygen 0600 + no overwrite; verify/import print counts and hashes only (no clinical text); exit codes', async () => {
  full(); const d = mkdtempSync(join(tmpdir(), 'nexa-s90-cli-')), kf = join(d, 'k.json'), run = (...a) => spawnSync(process.execPath, [TOOL, ...a], { encoding: 'utf8' });
  const kg = run('keygen', '--out', kf); assert.equal(kg.status, 0); const pub = JSON.parse(kg.stdout).public_key; assert.match(pub, /^nexapub1-/); assert.equal(statSync(kf).mode & 0o777, 0o600);
  assert.notEqual(run('keygen', '--out', kf).status, 0, 'never overwrites an existing private key'); assert.ok(readFileSync(kf, 'utf8').includes('pkcs8'));
  const file = join(d, 'a.nexa-export'); writeFileSync(file, (await build({ recipientPublicKey: pub })).bytes);   // complete? E1 has transcript/AI/radar/audio finalized
  const v = run('verify', file, '--key', kf); assert.ok([0, 3].includes(v.status), v.stderr + v.stdout); assert.ok(!(v.stdout + v.stderr).includes(MARK) && !v.stdout.includes('Paciente refere'), 'no clinical content printed');
  assert.equal(JSON.parse(v.stdout).integrity, 'ok'); const rep = JSON.parse(v.stdout); assert.ok(rep.records[0].record_sha256 && rep.chain_head);
  const im = run('import', file, '--key', kf, '--out', join(d, 'out'), '--synthetic-lab'); assert.ok([0, 3].includes(im.status)); assert.ok(!im.stdout.includes(MARK)); assert.equal(run('import', file, '--key', kf, '--out', join(d, 'out'), '--synthetic-lab').stdout.includes('already_imported'), true);
  const b = readFileSync(file); b[b.length >> 1] ^= 4; writeFileSync(file + '.bad', b); const bad = run('verify', file + '.bad', '--key', kf); assert.equal(bad.status, 2); assert.match(bad.stderr, /AUTH_FAILED|HEADER_INVALID|TRUNCATED/);
  const ro = run('verify', file, '--key', join(d, 'missing.json')); assert.equal(ro.status, 2); rmSync(d, { recursive: true });
});

// ---------- helpers ----------
function tree(dir) { const out = []; const walk = (p) => { for (const n of readdirSync(p, { withFileTypes: true })) { const q = join(p, n.name); if (n.isDirectory()) walk(q); else out.push(q.slice(dir.length) + ':' + sha(readFileSync(q))); } }; walk(dir); return out.sort(); }
/** Re-seals a package with VALID crypto but altered header/body (passphrase mode only): tests the semantic layer. */
function forge(buf, { passphrase, body, hdr }) {
  const p = tool.parse(buf), key = pbkdf2Sync(Buffer.from(passphrase.normalize('NFKC')), Buffer.from(p.header.kdf.salt, 'base64'), Math.max(p.header.kdf.iterations, 1000), 32, 'sha256');
  const dec = tool.decrypt(buf, { passphrase }), parts = dec.plain.map((x) => Buffer.from(x));   // decrypt with the ORIGINAL header (valid), then re-encrypt under the modified one
  const header = structuredClone(p.header); if (hdr) hdr(header);
  if (body) { const j = JSON.parse(parts[0]); body(j); parts[0] = Buffer.from(JSON.stringify(j)); }
  header.segment_lengths = parts.map((x) => x.length + 28);
  const hb = Buffer.from(JSON.stringify(header)), hh = sha(hb), len = Buffer.alloc(4); len.writeUInt32BE(hb.length);
  const segs = parts.map((pt, i) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv); c.setAAD(Buffer.from(`nexa-export-v1|${hh}|${i}`)); const ct = Buffer.concat([c.update(pt), c.final()]); return Buffer.concat([iv, ct, c.getAuthTag()]); });
  return Buffer.concat([tool.MAGIC, len, hb, ...segs]);
}

test('S90 independent: omitted audio option creates a text-only package', async () => {
  full();
  const { kf, pub } = priv();
  const out = await exp.build({ ownerId: A, recipientPublicKey: pub });
  assert.equal(out.summary.audio_chunks, 0);
  const body = JSON.parse(tool.decrypt(Buffer.from(out.bytes), { keyFile: kf }).plain[0]);
  assert.equal(body.records[0].audio.status, 'not_requested');
});

test('S90 independent: in-flight export rejects a signed-in owner change', async () => {
  full();
  const { pub } = priv();
  const read = win.nexaEncounterAutosave18101.all;
  win.nexaEncounterAutosave18101.all = async () => {
    const rows = await read();
    profile = B;
    return rows;
  };
  try {
    await assert.rejects(() => build({ recipientPublicKey: pub }), { code: 'EXPORT_OWNER_CHANGED' });
  } finally {
    profile = A;
    win.nexaEncounterAutosave18101.all = read;
  }
});

test('S90 independent: a receipt cannot mask changed restored content', async (t) => {
  full();
  const { kf, pub } = priv();
  const out = mkdtempSync(join(tmpdir(), 'nexa-s90-integrity-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const sealed = Buffer.from((await build({ recipientPublicKey: pub })).bytes);
  const first = importLab(sealed, { keyFile: kf }, out);
  const idx = JSON.parse(readFileSync(join(first.root, 'index.json'), 'utf8'));
  const ref = idx.encounters[E1].versions[0].record_sha256;
  const obj = join(first.root, 'objects', ref.slice(0, 2), ref);
  const row = JSON.parse(readFileSync(obj, 'utf8'));
  row.structured_fields.fields_all.hda = 'SINTETICO-TEXTO-ALTERADO';
  writeFileSync(obj, JSON.stringify(row));
  const source = { owner_ref: sha(A), encounters: { [E1]: { fields_sha256: sha(canonical(fieldsOf(MARK))) } } };
  const compared = tool.compareImport(out, source);
  assert.throws(() => importLab(sealed, { keyFile: kf }, out), { code: 'RESTORE_READBACK_FAILED' });
  assert.equal(compared.ok, false);
});

test('S90 independent: compare rejects mismatching assembled audio even if chunks still match', async (t) => {
  full();
  const { kf, pub } = priv();
  const out = mkdtempSync(join(tmpdir(), 'nexa-s90-assembled-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const sealed = Buffer.from((await build({ recipientPublicKey: pub })).bytes);
  const result = importLab(sealed, { keyFile: kf }, out);
  writeFileSync(join(result.root, 'audio', S1 + '.webm'), Buffer.from('altered synthetic bytes'));
  const source = { owner_ref: sha(A), encounters: { [E1]: { audio: { [S1]: store.sessions[0].chunks.map((c) => sha(c)) } } } };
  assert.equal(tool.compareImport(out, source).ok, false);
});


test('S90 independent: cleartext restoration requires explicit synthetic lab selection', async (t) => {
  full();
  const { kf, pub } = priv();
  const out = mkdtempSync(join(tmpdir(), 'nexa-s90-restore-scope-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const sealed = Buffer.from((await build({ recipientPublicKey: pub })).bytes);
  assert.throws(() => tool.importPackage(sealed, { keyFile: kf }, out), { code: 'RESTORE_SYNTHETIC_LAB_REQUIRED' });
  assert.deepEqual(readdirSync(out), []);
});

test('S90 independent: malformed archive record or session identity fails before restore', async () => {
  full();
  const passphrase = 'synthetic scope test passphrase';
  const buf = Buffer.from((await build({ passphrase })).bytes);
  const changedRecord = forge(buf, { passphrase, body: (x) => { x.records[0].encounter_id = 'invalid-record-id'; } });
  const changedSession = forge(buf, { passphrase, body: (x) => { x.manifest.audio[0].session_id = 'invalid-session-id'; } });
  assert.throws(() => tool.verifyBuffer(changedRecord, { passphrase }), { code: 'RECORD_ID_INVALID' });
  assert.throws(() => tool.verifyBuffer(changedSession, { passphrase }), { code: 'AUDIO_ID_INVALID' });
});

test('S90 independent: a damaged destination index refuses any further writes', async () => {
  full();
  const { d, pub, kf } = priv();
  const out = join(d, 'restore');
  try {
    const first = Buffer.from((await build({ recipientPublicKey: pub })).bytes);
    const imported = importLab(first, { keyFile: kf }, out);
    writeFileSync(join(imported.root, 'index.json'), '{');
    store.rows[0] = row(A, E1, 'fictitious-later-revision');
    const second = Buffer.from((await build({ recipientPublicKey: pub })).bytes);
    const before = tree(out);
    assert.throws(() => importLab(second, { keyFile: kf }, out), e => e.code === 'RESTORE_INDEX_INVALID');
    assert.deepEqual(tree(out), before);
  } finally {
    rmSync(d, { recursive: true });
  }
});

test('S90 independent: a second restore process cannot write to a locked owner destination', async () => {
  full();
  const { d, pub, kf } = priv();
  try {
    const out = join(d, 'restore'), file = join(d, 'fixture.nexa-export');
    const data = Buffer.from((await build({ recipientPublicKey: pub })).bytes);
    const imported = importLab(data, { keyFile: kf }, out);
    const lock = join(imported.root, '.restore.lock');
    writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
    writeFileSync(file, data, { mode: 0o600 });
    const before = tree(out);
    const child = spawnSync(process.execPath, [TOOL, 'import', file, '--key', kf, '--out', out, '--synthetic-lab'], { encoding: 'utf8' });
    assert.notEqual(child.status, 0);
    assert.match(child.stdout + child.stderr, /RESTORE_IN_PROGRESS_OR_STALE/);
    assert.deepEqual(tree(out), before);
    rmSync(lock);
    assert.equal(importLab(data, { keyFile: kf }, out).status, 'already_imported');
  } finally {
    rmSync(d, { recursive: true });
  }
});
