// OFFLINE linter for AWS-style IAM / KMS key policy JSON templates (no network, no AWS SDK). Flags risky patterns before any future deployment.
import { readFileSync } from 'node:fs';
export function lint(doc, name = 'policy') {
  const findings = [], stmts = [].concat(doc.Statement || []);
  const arr = (x) => (x == null ? [] : [].concat(x));
  stmts.forEach((s, i) => {
    const id = `${name}#${s.Sid || i}`, eff = s.Effect, acts = arr(s.Action), res = arr(s.Resource), pr = s.Principal;
    if (eff === 'Allow' && acts.some((a) => a === '*' || /:\*$/.test(a)) && !/Deny/.test(s.Sid || '')) findings.push({ id, level: 'WARN', msg: 'wildcard action in Allow' });
    if (eff === 'Allow' && res.includes('*') && pr == null) findings.push({ id, level: 'FAIL', msg: 'Allow on Resource "*" in an identity policy' });   // in a KMS key policy (has Principal) "*" means the key itself
    if (eff === 'Allow' && (pr === '*' || pr?.AWS === '*')) findings.push({ id, level: 'FAIL', msg: 'Allow to Principal "*"' });
    if (eff === 'Allow' && acts.some((a) => /^kms:(ScheduleKeyDeletion|DisableKey|PutKeyPolicy|CreateGrant)$/i.test(a)) && !s.Condition) findings.push({ id, level: 'WARN', msg: 'dangerous KMS admin action without Condition' });
  });
  const hasTlsDeny = stmts.some((s) => s.Effect === 'Deny' && JSON.stringify(s.Condition || {}).includes('aws:SecureTransport'));
  if (!hasTlsDeny && stmts.some((s) => arr(s.Resource).some((r) => /^arn:aws:s3:/.test(r)))) findings.push({ id: name, level: 'WARN', msg: 'S3 policy without Deny on aws:SecureTransport=false' });
  return { name, statements: stmts.length, findings, pass: !findings.some((f) => f.level === 'FAIL') };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  let bad = 0; for (const f of process.argv.slice(2)) { const r = lint(JSON.parse(readFileSync(f, 'utf8')), f.split('/').pop()); console.log(JSON.stringify(r)); if (!r.pass) bad++; } process.exit(bad ? 1 : 0);
}
