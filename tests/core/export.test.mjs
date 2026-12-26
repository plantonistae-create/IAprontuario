import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { signSyntheticChain, syntheticAttestation } from '../helpers/core-export-chain.mjs';
import { planEncounterExport } from '../../experimental/nexa-core-capture-eligibility.V523.mjs';
import { verifyChain, snapshotDigest } from '../../core/export/chain.mjs';
import { createEphemeralSigner, createTrustStore, createNonceStore, verifyEnvelope, spkiSha256, ENVELOPE_FIELDS, ENVELOPE_PROTOCOL, MAX_TTL_MS } from '../../core/export/envelope.mjs';
import { authorizeExport } from '../../core/export/authorize.mjs';
import { grant } from './helpers.mjs';

const OWNER = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa', ENC = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb', OWNER2 = 'cccccccc-3333-4333-8333-cccccccccccc', ENC2 = 'dddddddd-4444-4444-8444-dddddddddddd';
const NOW = Date.UTC(2026, 10, 29, 12, 0, 0), AUD = 'nexa-core-offline-worker', ENV = 'synthetic-lab';
const ROWS = [['transcript_final', { text: 'consulta sintetica' }], ['clinical_fields', { medicacoes: [] }], ['provenance', { provider: 'p', model: 'm', model_version: '1', pipeline_version: 'v1' }]];
const mkChain = (owner = OWNER, enc = ENC, rows = ROWS) => { const chain = signSyntheticChain(rows, { ownerId: owner, encounterId: enc }); return { chain, attestation: syntheticAttestation(chain, { ownerId: owner, encounterId: enc }), ownerId: owner, encounterId: enc }; };
const world = () => {
  const signer = createEphemeralSigner(), trust = createTrustStore(), nonces = createNonceStore();
  trust.pin({ keyId: signer.keyId, publicKey: signer.publicKey, pinnedSpkiSha256: signer.spki_sha256, issuer: signer.issuer });
  const snap = mkChain(), issue = (o = {}) => signer.issue({ ...snap, audience: AUD, environment: ENV, nonce: 'nonce-0001-abcdef', now: NOW, ...o });
  return { signer, trust, nonces, snap, issue, expected: { issuer: signer.issuer, audience: AUD, environment: ENV }, ctx: (o = {}) => ({ trust, nonces, expected: { issuer: signer.issuer, audience: AUD, environment: ENV }, snapshot: snap, now: NOW + 1000, ...o }) };
};
const rightsGrant = (o = {}) => grant({ record_id: 'x', owner: OWNER, encounter: ENC, modality: 'transcript', source_policy: 'synthetic' }, { task: 'asr', purpose: 'training', grant_id: 'g-export-1', issued_at: '2026-11-01T00:00:00Z', expires_at: '2026-12-31T00:00:00Z', ...o });
const reasons = (r) => r.reasons.join(',');

test('chain verification re-implementation agrees with the V5.23 planner on valid and tampered chains', () => {
  const attacks = {
    valid: (s) => s,
    payload_canonical_tampered: (s) => { const c = structuredClone(s.chain); c[1].payload_canonical = '{"medicacoes":["x"]}'; return { ...s, chain: c }; },
    payload_object_diverges: (s) => { const c = structuredClone(s.chain); c[0].payload = { text: 'outra' }; return { ...s, chain: c }; },
    parent_swapped: (s) => { const c = structuredClone(s.chain); c[2].parent_digest = c[0].record_digest; return { ...s, chain: c }; },
    seq_gap: (s) => { const c = structuredClone(s.chain); c[1].seq = 5; return { ...s, chain: c }; },
    record_digest_forged: (s) => { const c = structuredClone(s.chain); c[2].record_digest = '1'.repeat(64); return { ...s, chain: c }; },
    wrong_owner: (s) => ({ ...s, ownerId: OWNER2 }),
    wrong_encounter: (s) => ({ ...s, encounterId: ENC2 }),
    attestation_wrong_head: (s) => ({ ...s, attestation: { ...s.attestation, head: '2'.repeat(64) } }),
    attestation_not_valid: (s) => ({ ...s, attestation: { ...s.attestation, valid: false } }),
    attestation_wrong_count: (s) => ({ ...s, attestation: { ...s.attestation, records: 9 } }),
    unknown_kind: (s) => { const c = structuredClone(s.chain); c[0].kind = 'nope'; return { ...s, chain: c }; },
    no_canonical: (s) => { const c = structuredClone(s.chain); delete c[0].payload_canonical; return { ...s, chain: c }; },
    empty: (s) => ({ ...s, chain: [] }),
  };
  for (const [name, f] of Object.entries(attacks)) {
    const s = f(mkChain()), mine = verifyChain(s.chain, s.attestation, s.ownerId, s.encounterId);
    const v523 = planEncounterExport({ ownerId: s.ownerId, encounterId: s.encounterId, chain: s.chain, serverAttestation: s.attestation, rights: {}, salt: 'x'.repeat(20), now: new Date(NOW) });
    const theirs = new Set(v523.reasons.filter((r) => r.startsWith('CHAIN_')));
    assert.equal(mine.ok, name === 'valid', name);
    if (name === 'valid') assert.equal(theirs.size, 0, 'V5.23 accepts the valid chain'); else assert.ok(theirs.size > 0 || mine.reasons.length > 0, name);
    if (name !== 'valid') for (const r of mine.reasons) assert.ok(theirs.has(r) || ['CHAIN_SCOPE_INVALID', 'CHAIN_EMPTY'].includes(r), `${name}: ${r} not flagged by V5.23 (${[...theirs]})`);
  }
  assert.deepEqual(verifyChain(mkChain().chain, mkChain().attestation, 'not-a-uuid', ENC).reasons, ['CHAIN_SCOPE_INVALID']);
});
test('S6.2 envelope: carries every required claim; signs only valid chains; short-lived', () => {
  const w = world(), env = w.issue(); assert.deepEqual(Object.keys(env.claims).sort(), [...ENVELOPE_FIELDS].sort());
  assert.equal(env.claims.schema_version, ENVELOPE_PROTOCOL); assert.equal(env.claims.count, 3); assert.equal(env.claims.head, w.snap.chain.at(-1).record_digest); assert.equal(env.claims.snapshot_digest, snapshotDigest(w.snap.chain, OWNER, ENC)); assert.equal(env.claims.owner_id, OWNER); assert.equal(Date.parse(env.claims.expires_at) - Date.parse(env.claims.issued_at), MAX_TTL_MS);
  assert.deepEqual(verifyEnvelope(env, w.ctx()), { ok: true, reasons: [], claims: env.claims });
  const bad = mkChain(); bad.chain[1].payload_canonical = '{"x":1}';
  assert.throws(() => w.signer.issue({ ...bad, audience: AUD, nonce: 'nonce-0002-abcdef', now: NOW }), { code: 'ENV_CHAIN_INVALID' });
  assert.throws(() => w.issue({ ttlMs: MAX_TTL_MS + 1 }), { code: 'ENV_TTL_INVALID' }); assert.throws(() => w.issue({ ttlMs: 0 }), { code: 'ENV_TTL_INVALID' }); assert.throws(() => w.issue({ environment: 'moon' }), { code: 'ENV_ENVIRONMENT_INVALID' }); assert.throws(() => w.issue({ nonce: 'x' }), { code: 'ENV_SCOPE_INVALID' }); assert.throws(() => w.issue({ now: 0 }), { code: 'ENV_CLOCK_INVALID' });
  assert.equal(Object.isFrozen(env) && Object.isFrozen(env.claims), true);
  assert.ok(!Object.keys(w.signer).some((k) => /private/i.test(k)) && !JSON.stringify(w.signer).includes('PRIVATE'), 'private key never leaves the signer closure');
});
test('adversarial: forged / tampered / wrong-key signatures are refused', () => {
  const w = world(), env = w.issue();
  const flip = (sig) => sig.slice(0, -2) + (sig.at(-2) === 'A' ? 'B' : 'A') + sig.at(-1);
  assert.equal(verifyEnvelope({ ...env, signature: flip(env.signature) }, w.ctx()).reasons[0], 'ENV_BAD_SIGNATURE');
  assert.equal(verifyEnvelope({ ...env, signature: 'A'.repeat(86) }, w.ctx()).reasons[0], 'ENV_BAD_SIGNATURE');
  for (const sig of ['', 'short', env.signature + 'A', null, 5]) assert.equal(verifyEnvelope({ ...env, signature: sig }, w.ctx()).reasons[0], 'ENV_SCHEMA');
  for (const [k, v] of [['count', 2], ['head', '3'.repeat(64)], ['owner_id', OWNER2], ['audience', 'other'], ['expires_at', new Date(NOW + 3600000).toISOString()], ['nonce', 'nonce-9999-zzzzzz'], ['snapshot_digest', '4'.repeat(64)]]) assert.ok(!verifyEnvelope({ signature: env.signature, claims: { ...env.claims, [k]: v } }, w.ctx()).ok, `tamper ${k}`);
  // attacker: own key, claims the trusted key_id, signs a perfectly valid-looking envelope
  const atk = generateKeyPairSync('ed25519'), claims = { ...env.claims }, bytes = Buffer.from(JSON.stringify([ENVELOPE_PROTOCOL, ...ENVELOPE_FIELDS.map((k) => claims[k])]), 'utf8');
  assert.equal(verifyEnvelope({ claims, signature: sign(null, bytes, atk.privateKey).toString('base64url') }, w.ctx()).reasons[0], 'ENV_BAD_SIGNATURE');
  // attacker key_id not pinned
  const c2 = { ...claims, key_id: 'lab-attacker' }, b2 = Buffer.from(JSON.stringify([ENVELOPE_PROTOCOL, ...ENVELOPE_FIELDS.map((k) => c2[k])]), 'utf8');
  assert.equal(verifyEnvelope({ claims: c2, signature: sign(null, b2, atk.privateKey).toString('base64url') }, w.ctx()).reasons[0], 'ENV_UNTRUSTED_KEY');
  // extra / missing claim fields, wrong protocol, valid:true smuggling
  assert.equal(verifyEnvelope({ ...env, claims: { ...env.claims, valid: true } }, w.ctx()).reasons[0], 'ENV_SCHEMA'); const { nonce, ...nn } = env.claims; assert.equal(verifyEnvelope({ ...env, claims: nn }, w.ctx()).reasons[0], 'ENV_SCHEMA');
  assert.equal(verifyEnvelope({ ...env, claims: { ...env.claims, schema_version: 'v0' } }, w.ctx()).reasons[0], 'ENV_SCHEMA_VERSION'); assert.equal(verifyEnvelope(null, w.ctx()).reasons[0], 'ENV_SCHEMA'); assert.equal(verifyEnvelope({}, w.ctx()).reasons[0], 'ENV_SCHEMA');
});
test('adversarial: key pinning (SPKI sha256), pin mismatch, wrong key type, revocation', () => {
  const w = world(), other = generateKeyPairSync('ed25519'), rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }), t = createTrustStore();
  assert.throws(() => t.pin({ keyId: 'k1', publicKey: other.publicKey, pinnedSpkiSha256: w.signer.spki_sha256 }), { code: 'ENV_KEY_PIN_MISMATCH' }); assert.throws(() => t.pin({ keyId: 'k1', publicKey: other.publicKey, pinnedSpkiSha256: 'nothex' }), { code: 'ENV_KEY_PIN_MISMATCH' });
  assert.throws(() => t.pin({ keyId: 'k2', publicKey: rsa.publicKey, pinnedSpkiSha256: spkiSha256(rsa.publicKey) }), { code: 'ENV_KEY_TYPE' }); assert.throws(() => t.pin({ keyId: 'k3', publicKey: other.privateKey, pinnedSpkiSha256: 'a'.repeat(64) }), { code: 'ENV_KEY_TYPE' });
  const env = w.issue(); assert.equal(verifyEnvelope(env, w.ctx()).ok, true);
  w.trust.revoke(w.signer.keyId); assert.equal(verifyEnvelope(env, w.ctx({ nonces: createNonceStore() })).reasons[0], 'ENV_KEY_REVOKED');
  assert.throws(() => w.trust.pin({ keyId: w.signer.keyId, publicKey: w.signer.publicKey, pinnedSpkiSha256: w.signer.spki_sha256 }), { code: 'ENV_KEY_REVOKED' }, 'revocation is sticky');
  const w2 = world(); const wrongIssuer = createTrustStore(); wrongIssuer.pin({ keyId: w2.signer.keyId, publicKey: w2.signer.publicKey, pinnedSpkiSha256: w2.signer.spki_sha256, issuer: 'someone-else' });
  assert.equal(verifyEnvelope(w2.issue(), { ...w2.ctx(), trust: wrongIssuer }).reasons[0], 'ENV_ISSUER');
});
test('adversarial: wrong audience / environment / issuer / scope expectations, expiry, not-yet-valid, clock', () => {
  const w = world(), env = w.issue(), c = (o) => w.ctx({ nonces: createNonceStore(), ...o });
  assert.equal(verifyEnvelope(env, c({ expected: { ...w.expected, audience: 'another-worker' } })).reasons[0], 'ENV_AUDIENCE'); assert.equal(verifyEnvelope(env, c({ expected: { ...w.expected, environment: 'production' } })).reasons[0], 'ENV_ENVIRONMENT');
  assert.equal(verifyEnvelope(env, c({ expected: { ...w.expected, issuer: 'evil' } })).reasons[0], 'ENV_ISSUER'); assert.equal(verifyEnvelope(env, c({ expected: { ...w.expected, owner_id: OWNER2 } })).reasons[0], 'ENV_SCOPE_MISMATCH'); assert.equal(verifyEnvelope(env, c({ expected: { ...w.expected, encounter_id: ENC2 } })).reasons[0], 'ENV_SCOPE_MISMATCH');
  assert.equal(verifyEnvelope(env, c({ now: NOW + MAX_TTL_MS })).reasons[0], 'ENV_EXPIRED'); assert.equal(verifyEnvelope(env, c({ now: NOW + MAX_TTL_MS + 99999 })).reasons[0], 'ENV_EXPIRED'); assert.equal(verifyEnvelope(env, c({ now: NOW - 1 })).reasons[0], 'ENV_NOT_YET_VALID');
  assert.equal(verifyEnvelope(env, c({ now: NOW + MAX_TTL_MS - 1 })).ok, true); assert.equal(verifyEnvelope(env, c({ now: 0 })).reasons[0], 'ENV_CLOCK_INVALID'); assert.equal(verifyEnvelope(env, c({ now: NaN })).reasons[0], 'ENV_CLOCK_INVALID');
  assert.equal(verifyEnvelope(env, c({ snapshot: undefined })).reasons[0], 'ENV_SNAPSHOT_REQUIRED');
});
test('adversarial: replayed nonce is refused (single use); failed verification does not burn the nonce', () => {
  const w = world(), env = w.issue();
  assert.equal(verifyEnvelope({ ...env, signature: 'A'.repeat(86) }, w.ctx()).ok, false); assert.equal(w.nonces.size(), 0);
  assert.equal(verifyEnvelope(env, w.ctx()).ok, true); assert.equal(w.nonces.size(), 1); assert.equal(verifyEnvelope(env, w.ctx()).reasons[0], 'ENV_REPLAY'); assert.equal(verifyEnvelope(env, w.ctx({ now: NOW + 5000 })).reasons[0], 'ENV_REPLAY');
  assert.equal(verifyEnvelope(env, w.ctx({ consume: false, nonces: createNonceStore() })).ok, true);
  // a new envelope with a fresh nonce is accepted; after expiry the nonce entry is pruned
  assert.equal(verifyEnvelope(w.issue({ nonce: 'nonce-0002-abcdef', now: NOW + 10 }), w.ctx({ now: NOW + 2000 })).ok, true);
  assert.equal(w.nonces.consume('nonce-0001-abcdef', NOW + 5, NOW + MAX_TTL_MS * 2), true, 'expired entries are pruned');
});
test('adversarial: swapped / altered snapshot under a valid envelope', () => {
  const w = world(), env = w.issue(), other = mkChain(OWNER2, ENC2), sameScope = mkChain(OWNER, ENC, [...ROWS, ['radar', { alerts: [] }]]);
  const ver = (snapshot) => verifyEnvelope(env, w.ctx({ snapshot, nonces: createNonceStore() }));
  assert.equal(ver(other).reasons[0], 'ENV_SCOPE_MISMATCH'); assert.equal(ver(sameScope).reasons[0], 'ENV_SNAPSHOT_MISMATCH');
  const reordered = structuredClone(w.snap); [reordered.chain[0], reordered.chain[1]] = [reordered.chain[1], reordered.chain[0]]; assert.ok(ver(reordered).reasons[0] === 'ENV_CHAIN_INVALID');
  const tampered = structuredClone(w.snap); tampered.chain[1].payload_canonical = '{"medicacoes":["x"]}'; tampered.chain[1].payload = { medicacoes: ['x'] }; assert.equal(ver(tampered).reasons[0], 'ENV_CHAIN_INVALID');
  const ownerSwap = { ...w.snap, ownerId: OWNER2 }; assert.ok(!ver(ownerSwap).ok);
  const sameHeadDifferentBytes = structuredClone(w.snap); sameHeadDifferentBytes.chain[0].payload_canonical = '{"text": "consulta sintetica"}'; assert.ok(!ver(sameHeadDifferentBytes).ok);
});
test('authorization: envelope + chain + rights gate; revoked / expired / wrong-purpose / missing grants block export', () => {
  const w = world(), env = w.issue(), run = (grants, o = {}) => authorizeExport({ envelope: env, snapshot: w.snap, trust: w.trust, nonces: createNonceStore(), expected: w.expected, grants, task: 'asr', purpose: 'training', now: NOW + 1000, ...o });
  const ok = run([rightsGrant()]); assert.equal(ok.authorized, true, reasons(ok)); assert.equal(ok.grant_id, 'g-export-1'); assert.equal(ok.claims.head, env.claims.head);
  assert.deepEqual(run([]).reasons, ['RIGHTS_NO_GRANT']); assert.equal(run([rightsGrant({ revoked_at: '2026-11-20T00:00:00Z' })]).reasons[0], 'RIGHTS_REVOKED'); assert.ok(run([rightsGrant({ expires_at: '2026-11-29T11:00:00Z', issued_at: '2026-11-01T00:00:00Z' })]).reasons.includes('RIGHTS_EXPIRED'));
  assert.equal(run([rightsGrant({ purpose: 'evaluation' })]).reasons[0], 'RIGHTS_NO_GRANT', 'evaluation grant does not authorize training');
  assert.equal(run([rightsGrant({ task: 'documentacao' })]).reasons[0], 'RIGHTS_NO_GRANT', 'ASR rights do not authorize documentation');
  assert.equal(run([rightsGrant({ owner: OWNER2 })]).reasons[0], 'RIGHTS_NO_GRANT'); assert.equal(run([rightsGrant({ encounter: ENC2 })]).reasons[0], 'RIGHTS_NO_GRANT'); assert.equal(run([rightsGrant({ modality: 'text' })]).reasons[0], 'RIGHTS_NO_GRANT');
  assert.equal(run([rightsGrant({ source_policy: 'licensed' })]).reasons[0], 'RIGHTS_NO_GRANT'); assert.equal(run([rightsGrant({ issued_at: '2026-12-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z' })]).reasons[0], 'RIGHTS_NOT_YET_VALID');
  assert.equal(run([{ ...rightsGrant(), extra: 1 }]).reasons[0], 'RIGHTS_NO_GRANT', 'malformed grant is ignored => default deny'); assert.equal(run(undefined).reasons[0], 'RIGHTS_NO_GRANT');
  assert.equal(run([rightsGrant()], { task: 'poesia' }).reasons[0], 'AUTH_REQUEST_INVALID'); assert.equal(run([rightsGrant()], { purpose: 'sell' }).reasons[0], 'AUTH_REQUEST_INVALID'); assert.equal(run([rightsGrant()], { modality: 'audio' }).reasons[0], 'AUTH_REQUEST_INVALID');
  // revoked AFTER the envelope was issued: valid signature does not help, and a later grant revision revokes (sticky)
  assert.equal(run([rightsGrant(), rightsGrant({ revision: 2, revoked_at: '2026-11-29T11:59:00Z' })]).authorized, false);
});
test('authorization: refused rights do not burn the nonce; allowed export is single-use; live grants source is re-read before release', () => {
  const w = world(), env = w.issue(), nonces = createNonceStore(), base = { envelope: env, snapshot: w.snap, trust: w.trust, nonces, expected: w.expected, task: 'asr', purpose: 'training', now: NOW + 1000 };
  assert.equal(authorizeExport({ ...base, grants: [] }).authorized, false); assert.equal(nonces.size(), 0);
  assert.equal(authorizeExport({ ...base, grants: [rightsGrant()] }).authorized, true); assert.equal(nonces.size(), 1);
  assert.deepEqual(authorizeExport({ ...base, grants: [rightsGrant()] }).reasons, ['ENV_REPLAY']);
  // grants source flips to REVOKED between the first check and the final pre-release check (race): export refused
  const w2 = world(), env2 = w2.issue(); let calls = 0; const live = () => (++calls === 1 ? [rightsGrant()] : [rightsGrant(), rightsGrant({ revision: 2, revoked_at: '2026-11-29T12:00:00Z' })]);
  const r = authorizeExport({ envelope: env2, snapshot: w2.snap, trust: w2.trust, nonces: createNonceStore(), expected: w2.expected, grants: live, task: 'asr', purpose: 'training', now: NOW + 1000 }); assert.equal(r.authorized, false); assert.equal(r.reasons[0], 'RIGHTS_REVOKED'); assert.equal(calls, 2);
  // a bad envelope never reaches the rights gate
  let reads = 0; const spy = () => { reads++; return [rightsGrant()]; }; const bad = authorizeExport({ ...base, nonces: createNonceStore(), envelope: { ...env, signature: 'A'.repeat(86) }, grants: spy }); assert.equal(bad.authorized, false); assert.equal(reads, 0);
});
test('authorization: the envelope never grants rights by itself and nothing is written or networked', async () => {
  const w = world(), env = w.issue(), r = authorizeExport({ envelope: env, snapshot: w.snap, trust: w.trust, nonces: createNonceStore(), expected: w.expected, grants: [], task: 'asr', purpose: 'evaluation', now: NOW + 1000 });
  assert.equal(r.authorized, false); assert.deepEqual(r.reasons, ['RIGHTS_NO_GRANT']);
  const { readFileSync } = await import('node:fs'); for (const f of ['envelope', 'chain', 'authorize']) assert.ok(!/writeFileSync|fetch\(|node:http|process\.env|exportKey|privateKey\.export/.test(readFileSync(new URL(`../../core/export/${f}.mjs`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')), f);
});

test('guided signed batch releases only structured pseudonymous A/B with current radar evaluation rights', async () => {
  const { buildGuidedRecord } = await import('../../core/radar/guided.mjs');
  const { buildRadarExportManifest, verifyRadarExportManifest, exportGuidedRadarBatch } = await import('../../core/radar/export.mjs');
  const { digestOf } = await import('../../core/lib/util.mjs');
  const { default: P } = await import('../../nexa-radar-guiado-core.js');
  const e = P.novoEstado(), log = [], at = new Date(NOW).toISOString(), salt = 'synthetic-radar-salt';
  P.gravar(e, 'sangue', { v: 'Não', origem: 'clique' }); P.registrar(e, log, at, 'physician_manual');
  P.gravar(e, 'sangue', { v: 'Sim', origem: 'clique' }); P.registrar(e, log, at, 'physician_manual');
  const r = buildGuidedRecord({ snapshot: { owner: OWNER, encounter: ENC, guided: P.guardar(e, log) }, meta: { synthetic: true, now: at } });
  const m = buildRadarExportManifest([r], { salt });
  assert.throws(() => buildRadarExportManifest([r], { salt, generatedAt: OWNER }), /MANIFEST_DATE_INVALID/);
  assert.equal(verifyRadarExportManifest(m, [r], { salt }).ok, true);
  const changed = structuredClone(m); changed.items[0].a_digest = '0'.repeat(64);
  assert.equal(verifyRadarExportManifest(changed, [r], { salt }).ok, false);
  const w = world(), rights = rightsGrant({ task: 'radar', purpose: 'evaluation', modality: 'text' });
  const run = (record, grants = [rights], tamper = false) => {
    const snapshot = mkChain(OWNER, ENC, [].concat(record).map((r) => ['radar', r]));
    const envelope = w.issue(snapshot);
    if (tamper) snapshot.chain[0].record_digest = '0'.repeat(64);
    return exportGuidedRadarBatch({ snapshot, envelope, trust: w.trust, nonces: createNonceStore(), expected: w.expected, grants, salt, now: NOW + 1000 });
  };
  const { batch, manifest } = run(r);
  assert.deepEqual(batch[0].B.entries, r.entries);
  assert.equal(batch[0].A.current.find((x) => x.ref === 'sangue').value, 'Sim');
  assert.equal(batch[0].C.eligible, false); assert.equal(batch[0].D.eligible, false);
  for (const id of [OWNER, ENC, r.consult_id, r.record_id]) assert.ok(!JSON.stringify({ batch, manifest }).includes(id));
  assert.throws(() => run(r, []), /RIGHTS_NO_GRANT/);
  let reads = 0;
  assert.throws(() => run(r, () => ++reads === 1 ? [rights] : []), /RIGHTS_NO_GRANT/);
  assert.equal(reads, 2);
  assert.throws(() => run({ ...r, synthetic: false }), /REAL_EXPORT_DISABLED/);
  assert.throws(() => run(r, [rights], true), /ENV_CHAIN_INVALID/);
  assert.throws(() => run({ ...r, log_digest: '0'.repeat(64) }), /LOG_DIGEST/);
  const earlier = { ...r, entries: r.entries.slice(0, -1) }; earlier.log_digest = digestOf(earlier.entries);
  assert.equal(run([earlier, r]).manifest.record_count, 2);
  assert.throws(() => run([r, earlier]), /RADAR_HISTORY_NOT_APPEND_ONLY/);
  assert.throws(() => run({ ...r, professional_id: OWNER2 }), /RADAR_SCOPE_MISMATCH/);
  for (const patch of [{ value: 'texto livre sintético' }, { detail: 'transcrição sintética' }, { ref: OWNER }]) {
    const bad = structuredClone(r); Object.assign(bad.entries[0], patch); bad.log_digest = digestOf(bad.entries);
    assert.throws(() => run(bad), /GUIDED_EXPORT_UNSTRUCTURED|RECORD_UNVERIFIED/);
  }
});
