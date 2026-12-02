#!/usr/bin/env node
// NEXA S9.0 — independent, zero-dependency tool for the .nexa-export package written by nexa-local-export-s90.js.
//   keygen --out <private-key-file>                           prints the PUBLIC key (paste into the app); the private key is written 0600 and never overwritten
//   verify <file> (--key <private-key-file> | --passphrase-file <f>)             decrypt + check EVERY hash, the manifest and the hash chain; prints counts/hashes only
//   import <file> (--key … | --passphrase-file …) --out <dir> --synthetic-lab    plaintext LAB restoration, validates physical readback
//   compare --import <dir> --source <source-hashes.json> [--allow-prefix]        compare an import with hashes taken independently from the source
// Exit codes: 0 ok and complete | 3 integrity ok but INCOMPLETE data is flagged | 2 integrity/key/format failure | 1 usage.
// It never prints clinical content. Integrity here is the criterion for "the copy is usable": a file that merely exists is not a backup.
import { createHash, createPrivateKey, createPublicKey, createDecipheriv, diffieHellman, hkdfSync, pbkdf2Sync, generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, openSync, writeSync, closeSync, readdirSync, unlinkSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { canonical } from '../preservation/util.mjs';

export const MAGIC = Buffer.from([78, 88, 69, 88, 80, 49, 0, 0]), MIN_PBKDF2 = 600000, PUB_PREFIX = 'nexapub1-';
const SPKI_P256 = Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex');
const sha = (b) => createHash('sha256').update(b).digest('hex');
export class ExportError extends Error { constructor(code, detail) { super(detail ? `${code}: ${detail}` : code); this.code = code; } }
const E = (c, d) => new ExportError(c, d);
const DIGEST = /^[a-f0-9]{64}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const b64u = (b) => Buffer.from(b).toString('base64url');

export function keygen() {
  const kp = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const spki = kp.publicKey.export({ format: 'der', type: 'spki' }), pkcs8 = kp.privateKey.export({ format: 'der', type: 'pkcs8' });
  const fp = sha(spki).slice(0, 32);
  return { publicKey: PUB_PREFIX + b64u(spki), fingerprint: fp, privateJson: JSON.stringify({ type: 'nexa-export-private-key', version: 1, curve: 'P-256', fingerprint: fp, pkcs8: Buffer.from(pkcs8).toString('base64') }) };
}
export function writePrivateKeyFile(path, json) {
  const fd = openSync(path, 'wx', 0o600);   // 'wx': never overwrite an existing key
  try { writeSync(fd, json + '\n'); } finally { closeSync(fd); }
}
function loadPrivate(file) {
  let j; try { j = JSON.parse(readFileSync(file, 'utf8')); } catch { throw E('KEY_FILE_INVALID'); }
  if (j?.type !== 'nexa-export-private-key' || j.version !== 1 || typeof j.pkcs8 !== 'string') throw E('KEY_FILE_INVALID');
  try { const priv = createPrivateKey({ key: Buffer.from(j.pkcs8, 'base64'), format: 'der', type: 'pkcs8' }); const spki = createPublicKey(priv).export({ format: 'der', type: 'spki' }); return { priv, fp: sha(spki).slice(0, 32) }; } catch { throw E('KEY_FILE_INVALID'); }
}

/** Structural parse: magic, header, exact length. Throws BAD_MAGIC | TRUNCATED | TRAILING_BYTES | HEADER_INVALID. */
export function parse(buf) {
  if (buf.length < 12 || !buf.subarray(0, 8).equals(MAGIC)) throw E('BAD_MAGIC');
  const hl = buf.readUInt32BE(8);
  if (hl < 2 || hl > (1 << 20)) throw E('HEADER_INVALID', 'length');
  if (12 + hl > buf.length) throw E('TRUNCATED', 'header');
  const hdrBytes = buf.subarray(12, 12 + hl); let header;
  try { header = JSON.parse(hdrBytes.toString('utf8')); } catch { throw E('HEADER_INVALID', 'json'); }
  if (!header || header.format !== 'nexa-export' || header.version !== 1 || header.cipher !== 'AES-256-GCM' || !['ecies-p256', 'passphrase-pbkdf2'].includes(header.mode)
    || !Array.isArray(header.segment_lengths) || !header.segment_lengths.length || !header.segment_lengths.every((n) => Number.isSafeInteger(n) && n >= 28 && n <= 2 ** 31)
    || typeof header.owner_ref !== 'string' || !/^[0-9a-f]{64}$/.test(header.owner_ref) || !/^[0-9a-f]{64}$/.test(String(header.chain_head))) throw E('HEADER_INVALID', 'fields');
  const total = 12 + hl + header.segment_lengths.reduce((a, b) => a + b, 0);
  if (buf.length < total) throw E('TRUNCATED', `have ${buf.length} need ${total}`);
  if (buf.length > total) throw E('TRAILING_BYTES', `have ${buf.length} need ${total}`);
  const segs = []; let off = 12 + hl; for (const n of header.segment_lengths) { segs.push(buf.subarray(off, off + n)); off += n; }
  return { header, hdrBytes, hdrHash: sha(hdrBytes), segs };
}
function deriveKey(header, { keyFile, passphrase }) {
  if (header.mode === 'ecies-p256') {
    if (!keyFile) throw E('KEY_REQUIRED', 'private key file needed');
    const { priv, fp } = loadPrivate(keyFile);
    if (header.recipient_fingerprint !== fp) throw E('WRONG_KEY', 'package was not encrypted to this key');
    let secret; try { const eph = Buffer.from(header.eph_pub, 'base64'); if (eph.length !== 65 || eph[0] !== 4) throw 0; secret = diffieHellman({ privateKey: priv, publicKey: createPublicKey({ key: Buffer.concat([SPKI_P256, eph]), format: 'der', type: 'spki' }) }); } catch { throw E('HEADER_INVALID', 'ephemeral key'); }
    return Buffer.from(hkdfSync('sha256', secret, Buffer.from(header.salt, 'base64'), Buffer.from('nexa-export-v1|aes-256-gcm|' + fp), 32));
  }
  if (!passphrase) throw E('KEY_REQUIRED', 'passphrase needed');
  const k = header.kdf; if (k?.name !== 'PBKDF2-SHA256' || !Number.isSafeInteger(k.iterations) || k.iterations < MIN_PBKDF2) throw E('KDF_DOWNGRADE', 'iterations below minimum');
  const key = pbkdf2Sync(Buffer.from(passphrase.normalize('NFKC')), Buffer.from(k.salt, 'base64'), k.iterations, 32, 'sha256');
  const kc = Buffer.from(String(header.keycheck || ''), 'base64');
  try { open(key, kc, Buffer.from('nexa-export-keycheck')); } catch { throw E('WRONG_KEY', 'passphrase (or key-derivation parameters) rejected'); }
  return key;
}
const open = (key, blob, aad) => { const d = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12)); d.setAAD(aad); d.setAuthTag(blob.subarray(blob.length - 16)); return Buffer.concat([d.update(blob.subarray(12, blob.length - 16)), d.final()]); };

/** Decrypts every segment with AAD bound to the whole header. Throws AUTH_FAILED naming the segment. */
export function decrypt(buf, creds) {
  const p = parse(buf), key = deriveKey(p.header, creds), plain = [];
  for (let i = 0; i < p.segs.length; i++) {
    try { plain.push(open(key, p.segs[i], Buffer.from(`nexa-export-v1|${p.hdrHash}|${i}`))); } catch { throw E('AUTH_FAILED', i === 0 ? 'segment 0 (manifest/records) or header altered' : `audio segment ${i} altered or reordered`); }
  }
  return { ...p, plain };
}

const incompleteKey = (x) => `${x.encounter_id}|${x.item}|${x.status}`;
function derivedIncomplete(records) {   // same rule as the exporter: what MUST be flagged given the record contents
  const out = [], flag = (enc, item, s) => { if (s && (s.status === 'missing' || s.status === 'partial')) out.push({ encounter_id: enc, item, status: s.status }); };
  for (const r of records) { const e = r.encounter_id; flag(e, 'local_record', { status: r.local_record === 'present' ? 'present' : 'missing' }); flag(e, 'transcript.original', r.transcript?.original); flag(e, 'ai_output_original', r.ai_output_original); flag(e, 'radar.snapshot', r.radar?.snapshot); flag(e, 'structured_fields', r.structured_fields); flag(e, 'audio', r.audio); for (const s of r.audio?.sessions || []) flag(e, 'audio.session:' + s.session_id, s); }
  return out;
}

/** Full verification. Returns a report with NO clinical content. Throws ExportError for key/format/crypto failures. */
export function verifyBuffer(buf, creds) {
  const d = decrypt(buf, creds), errors = [], note = (code, detail) => errors.push(detail ? { code, detail } : { code });
  let body; try { body = JSON.parse(d.plain[0].toString('utf8')); } catch { throw E('MANIFEST_INVALID', 'segment 0 is not JSON'); }
  const { manifest, records } = body || {};
  if (manifest?.schema !== 'nexa-export-manifest-v1' || !Array.isArray(records) || !Array.isArray(manifest.records) || !Array.isArray(manifest.audio) || !Array.isArray(manifest.incomplete)) throw E('MANIFEST_INVALID', 'schema');
  if (manifest.owner_ref !== d.header.owner_ref) note('OWNER_REF_MISMATCH');
  if (manifest.trainingAuthorized !== false) note('POLICY_TRAINING_AUTHORIZED_NOT_FALSE');
  if (manifest.created_at !== d.header.created_at) note('CREATED_AT_MISMATCH');
  // records
  if (records.length !== manifest.records.length) note('RECORD_COUNT_MISMATCH');
  const seen = new Set(), recSha = [];
  records.forEach((r, i) => {
    if (!r || !ID.test(r.encounter_id) || !ID.test(r.owner_id)) throw E('RECORD_ID_INVALID');
    const h = sha(canonical(r)), m = manifest.records[i];
    recSha.push(h);
    if (!m || m.ref !== 'record:' + r.encounter_id || m.sha256 !== h) note('RECORD_HASH_MISMATCH', String(r.encounter_id).slice(0, 8));
    if (seen.has(r.encounter_id)) note('DUPLICATE_ENCOUNTER', String(r.encounter_id).slice(0, 8)); seen.add(r.encounter_id);
    if (sha(String(r.owner_id)) !== d.header.owner_ref) note('RECORD_OWNER_MISMATCH', String(r.encounter_id).slice(0, 8));
    if (r.trainingAuthorized !== false || r.authorization?.trainingAuthorized !== false || r.trainingEligibility?.status !== 'not_assessed') note('POLICY_TRAINING_FIELDS', String(r.encounter_id).slice(0, 8));
    const fa = r.structured_fields?.fields_all; if (fa && r.structured_fields.fields_sha256 !== sha(canonical(fa))) note('FIELDS_HASH_MISMATCH', String(r.encounter_id).slice(0, 8));
  });
  // audio chunks (segment 1..n in manifest order)
  let seg = 1, chunkCount = 0; const audioRep = [], seenAudio = new Set();
  for (const a of manifest.audio) {
    if (!a || !ID.test(a.session_id) || !ID.test(a.encounter_id)) throw E('AUDIO_ID_INVALID');
    if (seenAudio.has(a.session_id.toLowerCase())) throw E('DUPLICATE_AUDIO_SESSION');
    seenAudio.add(a.session_id.toLowerCase());
    if (!Array.isArray(a.chunks)) throw E('AUDIO_CHUNK_LIST_INVALID');
    if (!seen.has(a.encounter_id)) note('AUDIO_FOR_UNKNOWN_ENCOUNTER');
    if (a.chunks.length !== a.included_chunks) note('AUDIO_CHUNK_LIST_MISMATCH', String(a.session_id).slice(0, 8));
    let ok = true;
    for (let i = 0; i < (a.chunks || []).length; i++) {
      const c = a.chunks[i];
      if (!c || !DIGEST.test(c.sha256)) throw E('AUDIO_CHUNK_METADATA_INVALID');
      const bytes = d.plain[seg++];
      if (c.seq !== i) { note('AUDIO_SEQ_GAP_OR_REORDER', `${String(a.session_id).slice(0, 8)}#${i}`); ok = false; }
      if (!bytes || bytes.length !== c.size || sha(bytes) !== c.sha256) { note('AUDIO_CHUNK_HASH_MISMATCH', `${String(a.session_id).slice(0, 8)}#${i}`); ok = false; }
      chunkCount++;
    }
    if (a.status === 'present' && !(a.finalized === true && a.expected_chunks === a.included_chunks && a.included_chunks > 0)) note('AUDIO_STATUS_INCONSISTENT', String(a.session_id).slice(0, 8));
    audioRep.push({ session: String(a.session_id).slice(0, 8), encounter: String(a.encounter_id).slice(0, 8), status: a.status, finalized: a.finalized, expected_chunks: a.expected_chunks, included_chunks: a.included_chunks, bytes_ok: ok });
  }
  if (seg !== d.plain.length) note('SEGMENT_COUNT_MISMATCH', `used ${seg} of ${d.plain.length}`);
  // chain
  let chain = sha('nexa-export-chain-v1|' + d.header.owner_ref); const items = [];
  records.forEach((r, i) => items.push({ ref: 'record:' + r.encounter_id, sha256: recSha[i] }));
  { let s = 1; for (const a of manifest.audio) for (let i = 0; i < a.chunks.length; i++) items.push({ ref: `audio:${a.session_id}:${i}`, sha256: d.plain[s] ? sha(d.plain[s]) : '' , _s: s++ }); }
  const rebuilt = items.map((it) => { chain = sha(`${chain}:${it.ref}:${it.sha256}`); return { ref: it.ref, sha256: it.sha256, chain }; });
  if (chain !== manifest.chain?.head) note('CHAIN_HEAD_MISMATCH', 'manifest');
  if (chain !== d.header.chain_head) note('CHAIN_HEAD_MISMATCH', 'header');
  if (canonical(rebuilt) !== canonical(manifest.chain?.items)) note('CHAIN_ITEMS_MISMATCH');
  // counts
  const c = d.header.counts || {};
  if (c.encounters !== records.length || c.records !== records.length || c.audio_chunks !== chunkCount || c.audio_sessions !== manifest.audio.length || c.segments !== d.plain.length || c.incomplete !== manifest.incomplete.length) note('HEADER_COUNTS_MISMATCH');
  if (canonical(manifest.counts) !== canonical({ encounters: records.length, records: records.length, audio_sessions: manifest.audio.length, audio_chunks: chunkCount, incomplete: manifest.incomplete.length })) note('MANIFEST_COUNTS_MISMATCH');
  // incomplete data must be stated, never hidden
  const want = new Set(derivedIncomplete(records).map(incompleteKey)), have = new Set(manifest.incomplete.map(incompleteKey));
  for (const k of want) if (!have.has(k)) note('INCOMPLETE_NOT_DECLARED', k.split('|')[1]);
  for (const k of have) if (!want.has(k)) note('INCOMPLETE_FLAG_UNSUPPORTED', k.split('|')[1]);
  const integrity = errors.length ? 'failed' : 'ok', declared = manifest.incomplete;
  return {
    integrity, completeness: declared.length ? 'incomplete' : 'complete', errors, mode: d.header.mode, created_at: d.header.created_at, file_sha256: sha(buf), owner_ref: d.header.owner_ref.slice(0, 16),
    counts: { encounters: records.length, audio_sessions: manifest.audio.length, audio_chunks: chunkCount, incomplete: declared.length, segments: d.plain.length }, chain_head: chain,
    records: records.map((r, i) => ({ encounter: String(r.encounter_id).slice(0, 8), record_sha256: recSha[i], fields_sha256: r.structured_fields?.fields_sha256 ?? null })),
    audio: audioRep, incomplete: declared.map((x) => ({ encounter: String(x.encounter_id).slice(0, 8), item: x.item, status: x.status, reason: x.reason ?? null })),
    _internal: { d, manifest, records, recSha },
  };
}
const publicReport = (r) => { const { _internal, ...rest } = r; return rest; };

/* ---------------- import (content-addressed, idempotent) ---------------- */
const writeAtomic = (path, data) => { mkdirSync(dirname(path), { recursive: true }); const tmp = path + '.tmp' + process.pid; writeFileSync(tmp, data, { mode: 0o600 }); renameSync(tmp, path); };
const readJson = (p, dflt) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return dflt; } };
const EXT = { 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/wav': 'wav' };
const objectPath = (root, digest) => {
  if (typeof digest !== 'string' || !DIGEST.test(digest)) throw E('RESTORE_READBACK_FAILED', 'invalid object digest');
  return join(root, 'objects', digest.slice(0, 2), digest);
};
function readObject(root, digest) {
  const data = readFileSync(objectPath(root, digest));
  if (sha(data) !== digest) throw E('RESTORE_READBACK_FAILED', 'object digest mismatch');
  return data;
}
const audioPath = (root, sid, audio) => {
  if (!ID.test(sid)) throw E('RESTORE_READBACK_FAILED', 'invalid session identity');
  const ext = EXT[String(audio.mime).split(';')[0]] || 'bin';
  return join(root, 'audio', sid + '.' + ext + (audio.status === 'present' ? '' : '.partial'));
};
function checkAudio(root, sid, audio) {
  const hash = createHash('sha256');
  for (const digest of audio.chunks) hash.update(readObject(root, digest));
  if (audio.chunks.length && hash.digest('hex') !== sha(readFileSync(audioPath(root, sid, audio)))) {
    throw E('RESTORE_READBACK_FAILED', 'assembled audio digest mismatch');
  }
}
function checkImported(root, manifest, records, recSha) {
  try {
    const index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
    if (index.schema !== 'nexa-export-index-v1' || index.owner_ref !== manifest.owner_ref) throw E('OWNER_MISMATCH');
    records.forEach((record, i) => {
      const version = index.encounters[record.encounter_id]?.versions?.find(x => x.record_sha256 === recSha[i]);
      if (!version) throw E('RESTORE_READBACK_FAILED', 'record absent from index');
      readObject(root, recSha[i]);
    });
    for (const a of manifest.audio) {
      const current = index.encounters[a.encounter_id]?.audio?.[a.session_id];
      if (!current || a.chunks.some((chunk, i) => chunk.sha256 !== current.chunks[i])) {
        throw E('RESTORE_READBACK_FAILED', 'chunk absent from index');
      }
      checkAudio(root, a.session_id, current);
    }
  } catch (cause) {
    if (cause instanceof ExportError && cause.code === 'RESTORE_READBACK_FAILED') throw cause;
    throw E('RESTORE_READBACK_FAILED', 'index, owner or restored bytes unavailable');
  }
}
export function importPackage(buf, creds, outDir, { syntheticLab = false } = {}) {
  // This importer materializes plaintext. It is authorized only for fictional fixtures.
  if (syntheticLab !== true) throw E('RESTORE_SYNTHETIC_LAB_REQUIRED');
  const rep = verifyBuffer(buf, creds);
  if (rep.integrity !== 'ok') throw E('INTEGRITY_FAILED', rep.errors.map((e) => e.code).join(','));
  const root = join(resolve(outDir), 'owner-' + rep._internal.d.header.owner_ref.slice(0, 16));
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const lock = join(root, '.restore.lock');
  let fd;
  try { fd = openSync(lock, 'wx', 0o600); }
  catch (cause) {
    if (cause.code === 'EEXIST') throw E('RESTORE_IN_PROGRESS_OR_STALE');
    throw E('RESTORE_LOCK_UNAVAILABLE');
  }
  try { return restorePackage(rep, root); }
  finally { closeSync(fd); unlinkSync(lock); }
}

function readRestoreIndex(root, owner) {
  let index;
  try {
    index = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'));
  } catch (cause) {
    if (cause.code === 'ENOENT') return { schema: 'nexa-export-index-v1', owner_ref: owner, encounters: {} };
    throw E('RESTORE_INDEX_INVALID');
  }
  if (index?.schema !== 'nexa-export-index-v1' || !index.encounters ||
      typeof index.encounters !== 'object' || Array.isArray(index.encounters)) throw E('RESTORE_INDEX_INVALID');
  if (index.owner_ref !== owner) throw E('OWNER_MISMATCH');
  return index;
}

function restorePackage(rep, root) {
  const { d, manifest, records, recSha } = rep._internal;
  const receipt = join(root, 'exports', manifest.chain.head + '.json');
  if (existsSync(receipt)) {
    checkImported(root, manifest, records, recSha);
    return { status: 'already_imported', chain_head: manifest.chain.head, new_records: 0, new_chunks: 0, existing_records: records.length, existing_chunks: rep.counts.audio_chunks, completeness: rep.completeness, root };
  }
  const obj = (h) => objectPath(root, h);
  const put = (h, data) => { const p = obj(h); if (existsSync(p)) { if (sha(readFileSync(p)) !== h) throw E('CORRUPT_OBJECT', h.slice(0, 12)); return false; } writeAtomic(p, data); return true; };
  const index = readRestoreIndex(root, d.header.owner_ref);
  let newRec = 0, oldRec = 0, newCh = 0, oldCh = 0;
  records.forEach((r, i) => {
    if (put(recSha[i], Buffer.from(canonical(r)))) newRec++; else oldRec++;
    const e = (index.encounters[r.encounter_id] ||= { versions: [], audio: {} });
    if (!e.versions.some((v) => v.record_sha256 === recSha[i])) e.versions.push({ record_sha256: recSha[i], export_chain_head: manifest.chain.head, exported_at: manifest.created_at });
  });
  let seg = 1;
  for (const a of manifest.audio) {
    const e = (index.encounters[a.encounter_id] ||= { versions: [], audio: {} }), prev = e.audio[a.session_id], hashes = [];
    for (const c of a.chunks) { if (put(c.sha256, d.plain[seg++])) newCh++; else oldCh++; hashes.push(c.sha256); }
    if (prev) { const n = Math.min(prev.chunks.length, hashes.length); for (let i = 0; i < n; i++) if (prev.chunks[i] !== hashes[i]) throw E('AUDIO_CONFLICT', `session ${String(a.session_id).slice(0, 8)} chunk ${i} differs from an earlier import`); }
    if (!prev || hashes.length >= prev.chunks.length) e.audio[a.session_id] = { chunks: hashes, mime: a.mime, finalized: a.finalized, expected_chunks: a.expected_chunks, status: a.status };
  }
  for (const [enc, e] of Object.entries(index.encounters)) for (const [sid, a] of Object.entries(e.audio)) {   // assembled audio, derived (re-creatable) from objects
    if (!a.chunks.length) continue; const base = join(root, 'audio', sid + '.' + (EXT[String(a.mime).split(';')[0]] || 'bin')), full = a.status === 'present';
    writeAtomic(base + (full ? '' : '.partial'), Buffer.concat(a.chunks.map((h) => readFileSync(obj(h))))); if (full && existsSync(base + '.partial')) unlinkSync(base + '.partial');
  }
  writeAtomic(join(root, 'index.json'), JSON.stringify(index, null, 1));
  checkImported(root, manifest, records, recSha);
  writeAtomic(receipt, JSON.stringify({ chain_head: manifest.chain.head, file_sha256: rep.file_sha256, imported_with: 'nexa-export-tool/1', counts: rep.counts, incomplete: rep.incomplete.length }, null, 1));   // written LAST: a crashed import is simply re-run
  return { status: 'imported', chain_head: manifest.chain.head, new_records: newRec, new_chunks: newCh, existing_records: oldRec, existing_chunks: oldCh, completeness: rep.completeness, root };
}

/* ---------------- compare an import with independently computed source hashes ---------------- */
export function compareImport(importDir, source, { allowPrefix = false } = {}) {
  const roots = readdirSync(resolve(importDir)).filter((n) => n.startsWith('owner-')); if (roots.length !== 1) throw E('IMPORT_DIR_INVALID', `expected exactly one owner-* folder, found ${roots.length}`);
  const root = join(resolve(importDir), roots[0]), index = readJson(join(root, 'index.json'), null); if (!index) throw E('IMPORT_DIR_INVALID', 'index.json');
  if (source.owner_ref && source.owner_ref !== index.owner_ref) throw E('OWNER_MISMATCH');
  const results = [], bad = [];
  for (const [enc, s] of Object.entries(source.encounters || {})) {
    const e = index.encounters[enc]; const r = { encounter: enc.slice(0, 8), fields: 'n/a', audio: {} };
    if (!e) { r.fields = 'MISSING_IN_IMPORT'; bad.push(enc.slice(0, 8) + ':encounter'); results.push(r); continue; }
    const latest = e.versions[e.versions.length - 1];
    if (s.fields_sha256 !== undefined) {
      const verifiedFields = (version) => {
        const record = JSON.parse(readObject(root, version.record_sha256).toString('utf8'));
        if (sha(String(record.owner_id)) !== index.owner_ref || record.encounter_id !== enc) throw E('RESTORE_READBACK_FAILED', 'record identity mismatch');
        return sha(canonical(record.structured_fields?.fields_all ?? null));
      };
      try {
        const current = verifiedFields(latest);
        const any = current === s.fields_sha256 || e.versions.some((v) => verifiedFields(v) === s.fields_sha256);
        r.fields = current === s.fields_sha256 ? 'MATCH_LATEST' : any ? 'MATCH_OLDER_VERSION' : 'MISMATCH';
      } catch { r.fields = 'CORRUPT'; }
      if (r.fields === 'MISMATCH' || r.fields === 'CORRUPT') bad.push(enc.slice(0, 8) + ':fields');
    }
    for (const [sid, want] of Object.entries(s.audio || {})) {
      const current = e.audio[sid], have = current?.chunks || [];
      const pre = allowPrefix && have.length > 0 && have.length <= want.length && have.every((h, i) => h === want[i]);
      const eq = current && have.length === want.length && have.every((h, i) => h === want[i]);
      const label = sid.slice(0, 8);
      r.audio[label] = eq ? 'MATCH' : pre ? 'PREFIX_ONLY' : 'MISMATCH';
      if (eq || pre) {
        try { checkAudio(root, sid, current); } catch { r.audio[label] = 'CORRUPT'; }
      }
      if (r.audio[label] === 'MISMATCH' || r.audio[label] === 'CORRUPT') bad.push(label + ':audio');
    }
    results.push(r);
  }
  return { ok: bad.length === 0, mismatches: bad, results };
}

/* ---------------- CLI ---------------- */
const arg = (a, f) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : undefined; };
function creds(a) { const kf = arg(a, '--key'), pf = arg(a, '--passphrase-file'); return { keyFile: kf, passphrase: pf ? readFileSync(pf, 'utf8').replace(/\r?\n$/, '') : process.env.NEXA_EXPORT_PASSPHRASE }; }
const out = (o) => process.stdout.write(JSON.stringify(o, null, 1) + '\n');
export function main(argv) {
  const [cmd, ...a] = argv;
  try {
    if (cmd === 'keygen') {
      const path = arg(a, '--out'); if (!path) { process.stderr.write('usage: keygen --out <private-key-file>\n'); return 1; }
      const k = keygen(); writePrivateKeyFile(path, k.privateJson); out({ public_key: k.publicKey, fingerprint: k.fingerprint, private_key_file: resolve(path), note: 'Keep the private key file OFFLINE (not on the clinic device). It is the only way to read exports.' }); return 0;
    }
    if (cmd === 'verify') { const f = a[0]; if (!f) return 1; const r = verifyBuffer(readFileSync(f), creds(a)); out(publicReport(r)); return r.integrity !== 'ok' ? 2 : r.completeness === 'incomplete' ? 3 : 0; }
    if (cmd === 'import') { const f = a[0], o = arg(a, '--out'); if (!f || !o) return 1; const r = importPackage(readFileSync(f), creds(a), o, { syntheticLab: a.includes('--synthetic-lab') }); out(r); return r.completeness === 'incomplete' ? 3 : 0; }
    if (cmd === 'compare') { const d = arg(a, '--import'), s = arg(a, '--source'); if (!d || !s) return 1; const r = compareImport(d, JSON.parse(readFileSync(s, 'utf8')), { allowPrefix: a.includes('--allow-prefix') }); out(r); return r.ok ? 0 : 2; }
    process.stderr.write('usage: nexa-export-tool.mjs keygen|verify|import|compare (see header comment)\n'); return 1;
  } catch (e) { process.stderr.write(JSON.stringify({ error: e.code || 'ERROR', detail: e instanceof ExportError ? e.message : undefined }) + '\n'); return 2; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
