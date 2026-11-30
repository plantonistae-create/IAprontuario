import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, codes, CaptureRecordSchema, validateCaptureRecord, validateProvenance, validateGrant, grantTuple, validateReviewHistory, isCoreApproved, validateQcFlags, isBlocked,
  validateDatasetManifest, validateIntegrityManifest, overallDigest, BANNER, validateAuthorizedManifest, AuthorizedManifestSchema } from '../../core/schemas/index.mjs';
import { sha256 } from '../../core/lib/util.mjs';
import { rec, grant } from './helpers.mjs';

test('capture record: valid, rejects unknown fields, bad version, missing fields, synthetic/policy mismatch', () => {
  assert.equal(validateCaptureRecord(rec()).ok, true);
  assert.ok(codes(validateCaptureRecord({ ...rec(), extra: 1 })).includes('UNKNOWN_FIELD'));
  assert.ok(codes(validateCaptureRecord({ ...rec(), schema_version: 'v0' })).includes('VERSION_MISMATCH'));
  const { text, ...noText } = rec(); assert.ok(codes(validateCaptureRecord(noText)).includes('MISSING_FIELD'));
  assert.ok(codes(validateCaptureRecord(rec({ synthetic: true, source_policy: 'licensed' }))).includes('SYNTHETIC_POLICY_MISMATCH'));
  assert.ok(codes(validateCaptureRecord(rec({ record_id: 'a b' }))).includes('PATTERN'));
  assert.ok(codes(validateCaptureRecord(rec({ turns: [{ speaker: 'robo', text: 'x' }] }))).includes('ENUM'));
  assert.ok(codes(validateCaptureRecord(rec({ labels: { medicacoes: [{ nome: 'x', dose: null, unidade: null, frequencia: null, extra: 1 }] } }))).includes('UNKNOWN_FIELD'), 'nested unknown fields rejected');
  assert.equal(validateCaptureRecord(null).ok, false);
  assert.equal(validateCaptureRecord([]).ok, false);
});
test('provenance: four mandatory fields, unreported-like values rejected', () => {
  assert.equal(validateProvenance({ provider: 'a', model: 'b', model_version: 'c', pipeline_version: 'd' }).ok, true);
  assert.ok(codes(validateProvenance({ provider: 'a', model: 'b', model_version: 'unreported', pipeline_version: 'd' })).includes('PROVENANCE_UNREPORTED'));
  assert.ok(codes(validateProvenance({ provider: 'a', model: 'b', model_version: 'Unreported', pipeline_version: 'd' })).includes('PROVENANCE_UNREPORTED'));
  assert.ok(codes(validateProvenance({ provider: 'a', model: 'b', pipeline_version: 'd' })).includes('MISSING_FIELD'));
  assert.ok(codes(validateProvenance({ provider: 'a', model: 'b', model_version: 'c', pipeline_version: 'd', x: 1 })).includes('UNKNOWN_FIELD'));
});
test('rights grant: tuple, revision, expiry/ordering, revocation field, unknown fields', () => {
  const r = rec(), g = grant(r);
  assert.equal(validateGrant(g).ok, true);
  assert.equal(grantTuple(g), 'own-a|enc-a|structuring|training|text|synthetic');
  assert.ok(codes(validateGrant(grant(r, { revision: 0 }))).includes('BELOW_MIN'));
  assert.ok(codes(validateGrant(grant(r, { expires_at: '2025-01-01T00:00:00Z' }))).includes('EXPIRY_BEFORE_ISSUE'));
  assert.ok(codes(validateGrant(grant(r, { purpose: 'resale' }))).includes('ENUM'));
  assert.ok(codes(validateGrant({ ...g, scope: ['x'] })).includes('UNKNOWN_FIELD'));
  assert.equal(validateGrant(grant(r, { revoked_at: '2026-02-01T00:00:00Z' })).ok, true);
  assert.ok(codes(validateGrant(grant(r, { revoked_at: 'yesterday' }))).includes('TYPE_ISO_DATE'));
});
const D = (c) => c.repeat(64).slice(0, 64);
const ev = (seq, role, action, before, after, at = `2026-03-0${seq}T00:00:00Z`) => ({ seq, at, actor: 'actor-x', actor_role: role, action, before_digest: before, after_digest: after });
test('review history: contiguous, digest-chained, role/action consistent; core approval needs the exact digest', () => {
  const ok = { schema_version: 'nexa-core-review-history-v1', record_id: 'rec-0001', events: [ev(1, 'machine', 'machine_output', null, D('a')), ev(2, 'physician', 'physician_edit', D('a'), D('b')), ev(3, 'core_reviewer', 'core_review_approve', D('b'), D('b'))] };
  assert.equal(validateReviewHistory(ok).ok, true);
  assert.equal(isCoreApproved(ok, D('b')), true);
  assert.equal(isCoreApproved(ok, D('a')), false);
  const phys = { ...ok, events: ok.events.slice(0, 2) }; assert.equal(isCoreApproved(phys, D('b')), false, 'a physician correction is not a Core review');
  const gap = structuredClone(ok); gap.events[1].seq = 3; assert.ok(codes(validateReviewHistory(gap)).includes('SEQ_GAP'));
  const broken = structuredClone(ok); broken.events[2].before_digest = D('c'); assert.ok(codes(validateReviewHistory(broken)).includes('CHAIN_BROKEN'));
  const role = structuredClone(ok); role.events[2].actor_role = 'physician'; assert.ok(codes(validateReviewHistory(role)).includes('ROLE_ACTION_MISMATCH'));
  const back = structuredClone(ok); back.events[1].at = '2020-01-01T00:00:00Z'; assert.ok(codes(validateReviewHistory(back)).includes('TIME_REGRESSION'));
  const first = structuredClone(ok); first.events[0].before_digest = D('f'); assert.ok(codes(validateReviewHistory(first)).includes('CHAIN_BROKEN'));
  const orphan = { ...ok, events: [ev(1, 'core_reviewer', 'core_review_approve', null, D('a'))] }; assert.ok(codes(validateReviewHistory(orphan)).includes('CORE_REVIEW_WITHOUT_PRIOR_OUTPUT'));
});
test('qc flags schema', () => {
  const qc = { schema_version: 'nexa-core-qc-flags-v1', record_id: 'rec-0001', flags: [{ code: 'PII_DETECTED', severity: 'block', detail: 'text:CPF' }] };
  assert.equal(validateQcFlags(qc).ok, true); assert.equal(isBlocked(qc), true);
  assert.equal(isBlocked({ flags: [{ code: 'NEAR_DUPLICATE', severity: 'warn', detail: '' }] }), false);
  assert.ok(codes(validateQcFlags({ ...qc, flags: [{ code: 'MADE_UP', severity: 'block', detail: '' }] })).includes('ENUM'));
  assert.ok(codes(validateQcFlags({ ...qc, extra: 1 })).includes('UNKNOWN_FIELD'));
});
const q = { schema_version: 'nexa-core-quality-report-v1', records_in: 1, records_out: 1, quarantined: {}, exact_duplicates_removed: 0, near_duplicate_clusters: 0, near_duplicate_records: 0, rights_blocked: 0, critical_tokens: { medicamento: 1 }, warnings: [], banner: BANNER };
const file = (p, c) => ({ path: p, sha256: sha256(c), bytes: c.length, records: 1 });
test('dataset + integrity manifest: valid, forged digest, duplicate/unexpected file entries, unknown fields', () => {
  const files = [file('train.jsonl', 'a'), file('test.jsonl', 'b')];
  const m = { schema_version: 'nexa-core-dataset-manifest-v1', dataset_version: 'v1', pipeline_version: 'p', task: 'structuring', synthetic: true, banner: BANNER, seed: 's', salt_fingerprint: '0123456789abcdef', ratios: { train: 0.8 }, near_dup_threshold: 0.8, generated_at: null,
    splits: { train: { records: 1, groups: 1, purpose: 'training' } }, files, overall_digest: overallDigest(files), quality: q };
  assert.equal(validateDatasetManifest(m).ok, true);
  assert.ok(codes(validateDatasetManifest({ ...m, banner: 'clinically validated' })).includes('VERSION_MISMATCH'), 'banner is mandatory and exact');
  assert.ok(codes(validateDatasetManifest({ ...m, files: [files[0], files[0]] })).includes('DUPLICATE_FILE_ENTRY'));
  assert.ok(codes(validateDatasetManifest({ ...m, files: [file('../evil.jsonl', 'x')] })).includes('PATTERN'));
  assert.ok(codes(validateDatasetManifest({ ...m, files: [file('weights.bin', 'x')] })).includes('UNEXPECTED_FILE_ENTRY'));
  assert.ok(codes(validateDatasetManifest({ ...m, salt: 'leak' })).includes('UNKNOWN_FIELD'));
  const im = { schema_version: 'nexa-core-integrity-manifest-v1', algorithm: 'sha256', entries: files, overall_digest: overallDigest(files) };
  assert.equal(validateIntegrityManifest(im).ok, true);
  assert.ok(codes(validateIntegrityManifest({ ...im, overall_digest: D('0') })).includes('DIGEST_MISMATCH'), 'forged overall digest');
  assert.ok(codes(validateIntegrityManifest({ ...im, entries: [{ ...files[0], sha256: D('1') }, files[1]] })).includes('DIGEST_MISMATCH'), 'forged entry digest');
  assert.equal(overallDigest(files), overallDigest([...files].reverse()), 'order independent');
});
test('authorized manifest: fail-closed on every defect', () => {
  const bytes = Buffer.from('{"a":1}\n'), d = sha256(bytes), now = new Date('2026-06-01T00:00:00Z');
  const am = { schema_version: 'nexa-core-authorized-manifest-v1', authorization_id: 'auth-000001', authorized_by: 'Comite X', authorized_at: '2026-05-01T00:00:00Z', expires_at: '2026-12-01T00:00:00Z', revoked_at: null, input_sha256: d, record_count: 1,
    purposes: ['evaluation', 'training'], tasks: ['structuring'], legal_basis_ref: 'ref-123', deidentification: { verified: true, verified_by: 'Revisor Humano', derivative_sha256: d } };
  const ctx = { inputBytes: bytes, recordCount: 1, purposes: ['training', 'evaluation'], task: 'structuring', now };
  assert.deepEqual(validateAuthorizedManifest(am, ctx), { ok: true, reasons: [] });
  const bad = (m, c = ctx) => validateAuthorizedManifest(m, c).reasons.join(',');
  assert.match(bad({ ...am, input_sha256: D('0'), deidentification: { ...am.deidentification, derivative_sha256: D('0') } }), /AUTH_INPUT_DIGEST_MISMATCH/);
  assert.match(bad({ ...am, deidentification: { ...am.deidentification, derivative_sha256: D('0') } }), /AUTH_DEID_DERIVATIVE_NOT_BOUND/);
  assert.match(bad({ ...am, expires_at: '2026-05-15T00:00:00Z' }), /AUTH_EXPIRED/);
  assert.match(bad({ ...am, revoked_at: '2026-05-20T00:00:00Z' }), /AUTH_REVOKED/);
  assert.match(bad({ ...am, record_count: 2 }), /AUTH_RECORD_COUNT_MISMATCH/);
  assert.match(bad({ ...am, purposes: ['evaluation'] }), /AUTH_PURPOSE_NOT_COVERED:training/);
  assert.match(bad(am, { ...ctx, task: 'asr' }), /AUTH_TASK_NOT_COVERED/);
  assert.match(bad({ ...am, deidentification: { ...am.deidentification, verified: false } }), /AUTH_MANIFEST_SCHEMA_INVALID/);
  assert.match(bad({ ...am, authorized_by: '' }), /AUTH_MANIFEST_SCHEMA_INVALID/);
  assert.match(bad({ ...am, extra: true }), /AUTH_UNKNOWN_FIELD/);
  assert.match(bad(am, { ...ctx, now: new Date('2026-04-01T00:00:00Z') }), /AUTH_NOT_YET_VALID/);
  assert.ok(AuthorizedManifestSchema.fields.deidentification);
});
test('engine: prototype-ish and non-plain objects are rejected', () => {
  class X { constructor() { this.a = 1; } }
  assert.equal(validate(CaptureRecordSchema, new X()).ok, false);
  assert.equal(validate(CaptureRecordSchema, 'str').ok, false);
});
