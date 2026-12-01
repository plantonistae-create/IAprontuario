import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { verify } from '../labs/nexa-preservation-admin/verify-admin-attestation.mjs'; import { lint } from '../labs/nexa-preservation-admin/lint-iam-policy.mjs';
const tpl = JSON.parse(readFileSync(new URL('../labs/nexa-preservation-admin/admin-attestation.template.json', import.meta.url), 'utf8'));
const full = () => { const d = structuredClone(tpl); d.prepared_on = '2026-12-01'; for (const k of Object.keys(d.mandatory)) d.mandatory[k] = 'YES — role: owner, ref 2026-12'; return d; };
test('template (all TODO) is NOT ready', () => { const r = verify(tpl); assert.equal(r.ready, false); assert.equal(r.missing_mandatory.length, 14); });
test('fully attested document is ready, but explicitly not an activation authorization', () => { const r = verify(full()); assert.equal(r.ready, true); assert.match(r.verdict, /NOT an activation/); });
test('one missing mandatory item blocks', () => { const d = full(); d.mandatory.root_mfa_enabled_hardware_or_authenticator = 'NO'; assert.equal(verify(d).ready, false); });
test('refuses secrets and account numbers', () => { for (const bad of ['AKIAABCDEFGHIJKLMNOP', '123456789012', 'password: hunter2']) { const d = full(); d.mandatory.account_recovery_contacts_two_independent = 'YES ' + bad; assert.equal(verify(d).ready, false, bad); } });
test('IAM linter flags wildcard resource/principal and passes the shipped KMS templates', () => {
  assert.equal(lint({ Statement: [{ Effect: 'Allow', Action: 's3:GetObject', Resource: '*' }] }).pass, false);
  assert.equal(lint({ Statement: [{ Effect: 'Allow', Action: 'kms:Decrypt', Resource: 'arn:aws:kms:x:1:key/k', Principal: '*' }] }).pass, false);
  const dir = new URL('../supabase/ops/V533/aws/', import.meta.url); let n = 0;
  for (const f of readdirSync(dir).filter((x) => /(iam|kms-key).*\.json$/.test(x))) { n++; const r = lint(JSON.parse(readFileSync(new URL(f, dir), 'utf8')), f); assert.equal(r.pass, true, f + JSON.stringify(r.findings)); }
  assert.ok(n >= 3);
});
