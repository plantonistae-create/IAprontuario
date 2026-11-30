import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, symlinkSync, mkdirSync, existsSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, assertPathAllowed } from '../../core/cli/build-dataset.mjs';
import { verifyDataset } from '../../core/dataset/pipeline.mjs';
import { toJsonl, sha256 } from '../../core/lib/util.mjs';
import { loadFixtures, rec, grant, SALT } from './helpers.mjs';

const run = (args) => { let out = '', err = ''; const code = main(args, { stdout: (s) => (out += s), stderr: (s) => (err += s) }); return { code, out, err }; };
const tmp = () => mkdtempSync(join(tmpdir(), 'core-cli-'));
const base = (dir, extra = []) => ['--input', join(dir, 'in.jsonl'), '--out', join(dir, 'out'), '--seed', 's1', '--salt', SALT, ...extra];

test('CLI builds a verified dataset from synthetic fixtures inside tmpdir', () => {
  const dir = tmp(); writeFileSync(join(dir, 'in.jsonl'), toJsonl(loadFixtures()));
  const r = run(base(dir, ['--now', '2026-06-01T00:00:00Z']));
  assert.equal(r.code, 0, r.err); assert.match(r.out, /SYNTHETIC — NOT CLINICALLY VALIDATED/);
  assert.equal(verifyDataset(join(dir, 'out')).ok, true);
  const dir2 = tmp(); writeFileSync(join(dir2, 'in.jsonl'), toJsonl(loadFixtures()));
  assert.equal(run(base(dir2, ['--now', '2026-06-01T00:00:00Z'])).code, 0);
  assert.equal(readFileSync(join(dir, 'out', 'integrity.json'), 'utf8').replace(/\s/g, ''), readFileSync(join(dir2, 'out', 'integrity.json'), 'utf8').replace(/\s/g, ''), 'same inputs => same integrity manifest');
});
test('CLI refuses paths outside os.tmpdir() unless --allow-path; symlink and .. escapes are caught', () => {
  const dir = tmp(); writeFileSync(join(dir, 'in.jsonl'), toJsonl(loadFixtures()));
  const outside = ['--input', join(dir, 'in.jsonl'), '--out', join(process.cwd(), 'core-test-out-should-not-exist'), '--seed', 's', '--salt', SALT];
  const r = run(outside); assert.equal(r.code, 3); assert.match(r.err, /PATH_OUTSIDE_TMPDIR/); assert.equal(existsSync(join(process.cwd(), 'core-test-out-should-not-exist')), false);
  const esc = run(['--input', join(dir, '..', '..', 'etc', 'hosts'), '--out', join(dir, 'o'), '--seed', 's', '--salt', SALT]); assert.equal(esc.code, 3); assert.match(esc.err, /PATH_OUTSIDE_TMPDIR/);
  const link = join(dir, 'link'); symlinkSync(process.cwd(), link);
  const viaLink = run(['--input', join(dir, 'in.jsonl'), '--out', join(link, 'escaped-out'), '--seed', 's', '--salt', SALT]); assert.equal(viaLink.code, 3); assert.match(viaLink.err, /PATH_OUTSIDE_TMPDIR/); assert.equal(existsSync(join(process.cwd(), 'escaped-out')), false);
  assert.throws(() => assertPathAllowed(tmpdir(), {}), { code: 'PATH_OUTSIDE_TMPDIR' }, 'tmpdir itself is not a valid target');
  assert.ok(assertPathAllowed(join(dir, 'new', 'deep'), {}).startsWith(realpathSync(tmpdir())));
  assert.equal(assertPathAllowed('/etc/hosts', { allowPath: true }).endsWith('hosts'), true);
  const allowed = run([...outside, '--allow-path', '--out', join(dir, 'allowed-out')]); assert.equal(allowed.code, 0, allowed.err);
});
test('CLI usage errors and refusals: missing args, unknown option, bad task, empty input, unparsable JSONL', () => {
  const dir = tmp(); writeFileSync(join(dir, 'in.jsonl'), toJsonl(loadFixtures()));
  assert.equal(run([]).code, 2); assert.equal(run(['--bogus']).code, 2); assert.equal(run(base(dir, ['--task', 'nope'])).code, 2);
  assert.equal(run(['--input']).code, 2);
  const e = tmp(); writeFileSync(join(e, 'in.jsonl'), ''); assert.equal(run(base(e)).code, 3);
  const j = tmp(); writeFileSync(join(j, 'in.jsonl'), '{bad json\n'); assert.match(run(base(j)).err, /JSONL_PARSE_ERROR/);
});
test('CLI refuses non-synthetic input without a valid --authorized-manifest (fail closed)', () => {
  const real = rec({ record_id: 'real-0001', synthetic: false, source_policy: 'licensed', text: 'registro autorizado sintetico para teste de recusa' });
  const dir = tmp(), bytes = toJsonl([real]); writeFileSync(join(dir, 'in.jsonl'), bytes);
  const r = run(base(dir)); assert.equal(r.code, 3); assert.match(r.err, /NON_SYNTHETIC_REFUSED/); assert.equal(existsSync(join(dir, 'out')), false);
  const mixed = tmp(); writeFileSync(join(mixed, 'in.jsonl'), toJsonl([...loadFixtures().slice(0, 3), real])); assert.match(run(base(mixed)).err, /NON_SYNTHETIC_REFUSED/, 'one non-synthetic record taints the batch');
  const d = sha256(bytes), now = '2026-06-01T00:00:00Z';
  const am = (o = {}) => ({ schema_version: 'nexa-core-authorized-manifest-v1', authorization_id: 'auth-000001', authorized_by: 'Comite X', authorized_at: '2026-05-01T00:00:00Z', expires_at: '2026-12-01T00:00:00Z', revoked_at: null, input_sha256: d, record_count: 1,
    purposes: ['evaluation', 'training'], tasks: ['structuring'], legal_basis_ref: 'ref-123', deidentification: { verified: true, verified_by: 'Revisor Humano', derivative_sha256: d }, ...o });
  const withManifest = (m, extra = []) => { writeFileSync(join(dir, 'am.json'), JSON.stringify(m)); return run(base(dir, ['--authorized-manifest', join(dir, 'am.json'), '--now', now, ...extra])); };
  assert.match(withManifest(am({ expires_at: '2026-05-02T00:00:00Z' })).err, /AUTH_EXPIRED/);
  assert.match(withManifest(am({ revoked_at: '2026-05-10T00:00:00Z' })).err, /AUTH_REVOKED/);
  assert.match(withManifest(am({ input_sha256: 'a'.repeat(64) })).err, /AUTH_INPUT_DIGEST_MISMATCH/);
  assert.match(withManifest(am({ forged: true })).err, /AUTH_MANIFEST_REJECTED/);
  assert.match(withManifest(am()).err, /GRANTS_REQUIRED/, 'valid manifest alone is not enough: grants are never auto-issued');
  assert.equal(existsSync(join(dir, 'out')), false, 'nothing written on any refusal');
  writeFileSync(join(dir, 'grants.jsonl'), toJsonl(['training', 'evaluation'].map((p) => grant(real, { purpose: p }))));
  const ok = withManifest(am(), ['--grants', join(dir, 'grants.jsonl')]); assert.equal(ok.code, 0, ok.err); assert.match(ok.out, /structurally only/);
  const res = verifyDataset(join(dir, 'out')); assert.equal(res.ok, true); assert.equal(res.manifest.synthetic, false);
});
test('CLI never treats a synthetic-looking flag mismatch as synthetic (source_policy must agree)', () => {
  const dir = tmp(); const sneaky = { ...rec({ record_id: 'sneak-001' }), synthetic: true, source_policy: 'licensed' };
  writeFileSync(join(dir, 'in.jsonl'), toJsonl([sneaky])); const r = run(base(dir)); assert.equal(r.code, 3); assert.match(r.err, /NON_SYNTHETIC_REFUSED/);
  mkdirSync(join(dir, 'x'));
});
