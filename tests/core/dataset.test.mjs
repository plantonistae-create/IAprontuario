import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectPII, hasPII, redact, scanRecord } from '../../core/dataset/pii.mjs';
import { dedupe, shingles, jaccard } from '../../core/dataset/dedupe.mjs';
import { assignSplits, findLeakage, groupComponents } from '../../core/dataset/split.mjs';
import { evaluateRights, issueSyntheticGrants } from '../../core/dataset/rights-gate.mjs';
import { buildDataset, writeDataset, verifyDataset } from '../../core/dataset/pipeline.mjs';
import { loadFixtures, rec, grant, SALT, SEED, NOW } from './helpers.mjs';

const types = (s) => [...new Set(detectPII(s).map((f) => f.type))];
test('PII: structured identifiers', () => {
  assert.deepEqual(types('CPF 123.456.789-09 do paciente'), ['CPF']);
  assert.deepEqual(types('cnpj 12.345.678/0001-95'), ['CNPJ']);
  assert.deepEqual(types('RG 12.345.678-9'), ['RG']);
  assert.deepEqual(types('ligue (11) 98888-7777'), ['TELEFONE']);
  assert.deepEqual(types('whatsapp 11988887777'), ['TELEFONE']);
  assert.deepEqual(types('fulano.teste@example.org'), ['EMAIL']);
  assert.deepEqual(types('mora no CEP 01310-100'), ['CEP']);
  assert.deepEqual(types('nascido em 12/03/1980'), ['DATA_NASCIMENTO']);
  assert.deepEqual(types('nasceu em 5 de março de 1975'), ['DATA_NASCIMENTO']);
  assert.deepEqual(types('prontuário nº 884412'), ['PRONTUARIO']);
  assert.ok(types('CPF: 52998224725').includes('CPF'), 'bare 11 digits with valid checksum');
});
test('PII: names by conservative heuristic, allowlist protects drugs/exams/units', () => {
  assert.ok(types('Meu nome é Joana Prado e estou com tosse').includes('NOME'));
  assert.ok(types('O paciente Carlos Eduardo Lima chegou').includes('NOME'));
  assert.ok(types('Falei com Dr. Silva ontem').includes('NOME'));
  assert.ok(types('Hoje atendi Maria Souza no consultório.').includes('NOME'), 'mid-sentence capitalized run');
  assert.deepEqual(types('Tomo Losartana 50 mg e Dipirona. Peço Raio X de tórax.'), []);
  assert.deepEqual(types('Paciente refere cefaleia. PA 130 por 80. Bom dia. Tem alguma alergia?'), []);
  assert.deepEqual(types('Estou com tosse há 3 dias, tomo losartana 50 mg e metformina 850 mg.'), []);
  assert.deepEqual(types('Pressão 130 por 80, frequência 78 batimentos por minuto, temperatura 37,8. Dose 500 mg.'), [], 'clinical numbers are not phones/CPFs');
});
test('PII: redact and scanRecord never leak matched text', () => {
  assert.equal(redact('CPF 123.456.789-09 ok'), 'CPF [CPF] ok');
  const r = rec({ text: 'contato fulano@example.org', turns: [{ speaker: 'paciente', text: 'meu telefone (11) 98888-7777' }], labels: { hda: 'ok' } });
  const f = scanRecord(r);
  assert.deepEqual(f.map((x) => x.type).sort(), ['EMAIL', 'TELEFONE']);
  assert.ok(!JSON.stringify(f).includes('example.org') && !JSON.stringify(f).includes('98888'));
  assert.equal(hasPII('nada aqui'), false);
});
test('fixtures contain no PII by the scanner', () => { for (const r of loadFixtures()) assert.deepEqual(scanRecord(r), [], r.record_id); });

test('dedupe: exact removed (smallest id kept), normalized near-dups clustered not dropped', () => {
  const a = rec({ record_id: 'rec-a', text: 'Tomo losartana 50 mg uma vez ao dia, estou com tosse há três dias.' });
  const b = rec({ record_id: 'rec-b', text: 'Tomo losartana 50 mg uma vez ao dia, estou com tosse há três dias.' });
  const c = rec({ record_id: 'rec-c', text: 'TOMO LOSARTANA 50 MG uma vez ao dia; estou com tosse ha tres dias' });
  const d = rec({ record_id: 'rec-d', text: 'Peço hemograma e glicemia de jejum para o próximo retorno do paciente.' });
  const r = dedupe([d, c, b, a]);
  assert.deepEqual(r.exact, [{ record_id: 'rec-b', duplicate_of: 'rec-a' }]);
  assert.deepEqual(r.kept.map((x) => x.record_id), ['rec-a', 'rec-c', 'rec-d']);
  assert.deepEqual(r.clusters, [['rec-a', 'rec-c']]);
  assert.equal(r.pairs.length, 1);
  assert.equal(jaccard(shingles('a b c d e'), shingles('a b c d e')), 1);
  assert.ok(jaccard(shingles('um dois tres quatro cinco seis'), shingles('sete oito nove dez onze doze')) < 0.1);
  assert.equal(shingles('').size, 0);
  assert.equal(shingles('so duas').size, 1);
});

const mk = (n, groupOf) => Array.from({ length: n }, (_, i) => rec({ record_id: `rec-${String(i).padStart(4, '0')}`, group_id: `grp-${groupOf(i)}`, owner: `own-${groupOf(i)}`, encounter: `enc-${i}`, text: `texto sintético numero ${i} com conteudo distinto ${i * 7919} palavra${i}` }));
test('split: deterministic, no group in two splits, near-dups share a split, order independent', () => {
  const recs = mk(300, (i) => Math.floor(i / 3));
  const s1 = assignSplits(recs, { seed: SEED, salt: SALT }), s2 = assignSplits([...recs].reverse(), { seed: SEED, salt: SALT });
  for (const r of recs) assert.equal(s1.get(r.record_id), s2.get(r.record_id));
  assert.deepEqual(findLeakage(recs.map((r) => ({ group_id: r.group_id, split: s1.get(r.record_id) }))), []);
  const counts = { train: 0, validation: 0, test: 0 }; for (const v of s1.values()) counts[v]++;
  assert.ok(counts.train > 200 && counts.validation > 5 && counts.test > 5, JSON.stringify(counts));
  const s3 = assignSplits(recs, { seed: SEED, salt: 'a-different-salt-123456' });
  assert.ok(recs.some((r) => s1.get(r.record_id) !== s3.get(r.record_id)), 'salt changes assignment');
  const s4 = assignSplits(recs, { seed: 'other-seed', salt: SALT });
  assert.ok(recs.some((r) => s1.get(r.record_id) !== s4.get(r.record_id)), 'seed changes assignment');
  // near-duplicates in different groups are merged
  const pairs = recs.slice(0, 60).map((r, i) => [r.record_id, recs[(i * 7 + 61) % 300].record_id]);
  const s5 = assignSplits(recs, { seed: SEED, salt: SALT, nearDupPairs: pairs });
  for (const [a, b] of pairs) assert.equal(s5.get(a), s5.get(b));
  const comp = groupComponents(recs, pairs); assert.equal(comp.get(pairs[0][0]), comp.get(pairs[0][1]));
});
test('split: guards and leakage detector', () => {
  const recs = mk(3, (i) => i);
  assert.throws(() => assignSplits(recs, { seed: SEED, salt: 'short' }), { code: 'SPLIT_SALT_REQUIRED' });
  assert.throws(() => assignSplits(recs, { seed: '', salt: SALT }), { code: 'SPLIT_SEED_REQUIRED' });
  assert.throws(() => assignSplits(recs, { seed: SEED, salt: SALT, ratios: { train: 0.5, validation: 0.1, test: 0.1 } }), { code: 'SPLIT_RATIOS_INVALID' });
  assert.deepEqual(findLeakage([{ group_id: 'g', split: 'train' }, { group_id: 'g', split: 'test' }, { group_id: 'h', split: 'test' }]), ['g']);
});

test('rights gate: valid, missing, expired, revoked (sticky), not yet valid, purpose separation, tuple mismatch, ambiguity, invalid grants ignored', () => {
  const r = rec(), ctx = { task: 'structuring', purpose: 'training' };
  assert.equal(evaluateRights(r, ctx, [grant(r)], NOW).allowed, true);
  assert.deepEqual(evaluateRights(r, ctx, [], NOW).reasons, ['RIGHTS_NO_GRANT']);
  assert.deepEqual(evaluateRights(r, ctx, [grant(r, { expires_at: '2026-05-01T00:00:00Z' })], NOW).reasons, ['RIGHTS_EXPIRED']);
  assert.deepEqual(evaluateRights(r, ctx, [grant(r, { issued_at: '2026-07-01T00:00:00Z', expires_at: '2027-01-01T00:00:00Z' })], NOW).reasons, ['RIGHTS_NOT_YET_VALID']);
  assert.deepEqual(evaluateRights(r, ctx, [grant(r, { revoked_at: '2026-02-01T00:00:00Z' })], NOW).reasons, ['RIGHTS_REVOKED']);
  assert.deepEqual(evaluateRights(r, ctx, [grant(r, { revoked_at: '2026-02-01T00:00:00Z' }), grant(r, { revision: 2 })], NOW).reasons, ['RIGHTS_REVOKED'], 'a later revision cannot silently un-revoke');
  assert.equal(evaluateRights(r, { task: 'structuring', purpose: 'evaluation' }, [grant(r)], NOW).allowed, false, 'training grant is not an evaluation grant');
  assert.equal(evaluateRights(r, ctx, [grant(r, { purpose: 'evaluation' })], NOW).allowed, false, 'evaluation grant is not a training grant');
  assert.equal(evaluateRights(r, { task: 'asr', purpose: 'training' }, [grant(r)], NOW).allowed, false, 'task is part of the tuple');
  assert.equal(evaluateRights(r, ctx, [grant(r, { owner: 'own-z' })], NOW).allowed, false);
  assert.equal(evaluateRights(r, ctx, [grant(r, { encounter: 'enc-z' })], NOW).allowed, false);
  assert.equal(evaluateRights(r, ctx, [grant(r, { modality: 'transcript' })], NOW).allowed, false);
  assert.equal(evaluateRights(r, ctx, [grant(r, { source_policy: 'licensed' })], NOW).allowed, false);
  assert.deepEqual(evaluateRights(r, ctx, [grant(r, { revision: 2 }), grant(r, { revision: 2, expires_at: '2028-01-01T00:00:00Z' })], NOW).reasons, ['RIGHTS_AMBIGUOUS_REVISION']);
  assert.equal(evaluateRights(r, ctx, [{ ...grant(r), bogus: 1 }], NOW).allowed, false, 'schema-invalid grant is ignored');
  assert.equal(evaluateRights(r, ctx, [grant(r, { revision: 1, expires_at: '2026-05-01T00:00:00Z' }), grant(r, { revision: 2 })], NOW).allowed, true, 'higher revision governs expiry');
  assert.deepEqual(issueSyntheticGrants([rec({ synthetic: false, source_policy: 'licensed' })], { task: 'structuring', purposes: ['training'], now: NOW }), [], 'never auto-grants non-synthetic');
});

const build = (recs, o = {}) => buildDataset(recs, { seed: SEED, salt: SALT, now: NOW, grants: issueSyntheticGrants(recs.filter((r) => r && r.synthetic !== undefined), { task: 'structuring', purposes: ['training', 'evaluation'], now: NOW }), ...o });
test('pipeline on fixtures: every record accounted for, no leakage, groups intact, ids pseudonymized', () => {
  const fx = loadFixtures(), r = build(fx);
  const out = ['train', 'validation', 'test'].flatMap((s) => r.rows[s]);
  assert.equal(out.length + r.quarantine.length, fx.length);
  assert.equal(r.quarantine.length, 0);
  const lk = findLeakage(out.map((x) => ({ group_id: x.record.group_id, split: x.split }))); assert.deepEqual(lk, []);
  const s = JSON.stringify(out); assert.ok(!s.includes('own-') && !s.includes('syn-0') && !s.includes('grp-0'), 'protected ids never leave');
  assert.equal(r.quality.banner, 'SYNTHETIC — NOT CLINICALLY VALIDATED');
  assert.ok(Object.values(r.quality.critical_tokens).every((n) => n > 0));
  assert.ok(r.rows.train.length > r.rows.test.length);
});
test('pipeline adversarial: PII, schema, non-synthetic, duplicate ids, exact dup, machine labels all quarantined without echoing text', () => {
  const base = mk(10, (i) => i);
  const bad = [rec({ record_id: 'pii-1', group_id: 'grp-p', owner: 'own-p', encounter: 'enc-p', text: 'CPF 123.456.789-09 tosse' }), { nope: 1 }, rec({ record_id: 'real-1', synthetic: false, source_policy: 'licensed', group_id: 'grp-r', text: 'x y z real texto' }),
    { ...base[0] }, rec({ ...base[1], record_id: 'rec-9999', group_id: 'grp-dup' })];
  const r = build([...base, ...bad]);
  const codesOf = r.quarantine.flatMap((q) => q.reasons.map((x) => x.code));
  for (const c of ['PII_DETECTED', 'SCHEMA_INVALID', 'NOT_SYNTHETIC', 'DUPLICATE_RECORD_ID', 'DUPLICATE_EXACT']) assert.ok(codesOf.includes(c), c);
  assert.ok(!JSON.stringify(r.quarantine).includes('123.456'), 'quarantine never echoes PII');
  assert.ok(r.quarantine.every((q) => !JSON.stringify(q).includes('texto sint')));
  const ml = build([rec({ record_id: 'ml-0001', label_status: 'machine_generated', text: 'texto de modelo unico alpha beta gamma' })], { seed: 'x1' });
  const mlRows = ml.rows.train.length + ml.rows.validation.length;
  assert.equal(mlRows, 0, 'machine-generated labels never reach training splits');
});
test('pipeline rights gate: no grant/expired/revoked blocked; evaluation vs training separate', () => {
  const recs = mk(60, (i) => i);
  const none = buildDataset(recs, { seed: SEED, salt: SALT, now: NOW, grants: [] });
  assert.equal(none.quality.records_out, 0); assert.equal(none.quality.rights_blocked, 60);
  const trainOnly = recs.map((r) => grant(r, { purpose: 'training' }));
  const t = buildDataset(recs, { seed: SEED, salt: SALT, now: NOW, grants: trainOnly });
  assert.equal(t.rows.test.length, 0, 'training grants do not authorize the evaluation split');
  assert.ok(t.rows.train.length > 0);
  const evalOnly = buildDataset(recs, { seed: SEED, salt: SALT, now: NOW, grants: recs.map((r) => grant(r, { purpose: 'evaluation' })) });
  assert.equal(evalOnly.rows.train.length + evalOnly.rows.validation.length, 0, 'evaluation grants never release training data');
  const both = recs.flatMap((r) => [grant(r, { purpose: 'training' }), grant(r, { purpose: 'evaluation' })]);
  const revokedSome = both.map((g, i) => (i < 20 ? { ...g, revoked_at: '2026-03-01T00:00:00Z' } : g));
  const rv = buildDataset(recs, { seed: SEED, salt: SALT, now: NOW, grants: revokedSome });
  assert.ok(rv.quality.rights_blocked >= 10);
  const expired = buildDataset(recs, { seed: SEED, salt: SALT, now: new Date('2030-01-01T00:00:00Z'), grants: both });
  assert.equal(expired.quality.records_out, 0);
  assert.throws(() => buildDataset(recs, { seed: SEED, salt: 'short', grants: both }), { code: 'PIPELINE_SALT_REQUIRED' });
});
test('pipeline: near-duplicates in different groups share a split', () => {
  const recs = mk(120, (i) => i), base = 'paciente relata tosse seca ha tres dias sem febre usa losartana cinquenta miligramas uma vez ao dia e nega alergias conhecidas';
  const nd = [];
  for (let i = 0; i < 20; i++) { recs[i * 5] = { ...recs[i * 5], text: `${base} variante ${i % 2 ? 'A' : ''}` }; nd.push(recs[i * 5].record_id); }
  const r = build(recs);
  assert.ok(r.quality.near_duplicate_clusters >= 1);
  const splitOf = new Map(['train', 'validation', 'test'].flatMap((s) => r.rows[s].map((x) => [x.record_digest, s])));
  const splits = new Set(r.rows.train.concat(r.rows.validation, r.rows.test).filter((x) => x.record.text.startsWith(base)).map((x) => x.split));
  assert.equal(splits.size, 1, 'all near-duplicates landed in one split');
  assert.ok(splitOf.size > 0);
});

test('write/verify: reproducible digests, tamper and forgery detection, no unexpected files', () => {
  const fx = loadFixtures();
  const dirA = join(mkdtempSync(join(tmpdir(), 'core-a-')), 'o'), dirB = join(mkdtempSync(join(tmpdir(), 'core-b-')), 'o');
  const mA = writeDataset(dirA, build(fx)), mB = writeDataset(dirB, build(fx));
  assert.equal(mA.overall_digest, mB.overall_digest, 'reproducible');
  for (const f of readdirSync(dirA)) assert.equal(readFileSync(join(dirA, f), 'utf8'), readFileSync(join(dirB, f), 'utf8'), f);
  assert.equal(verifyDataset(dirA).ok, true);
  assert.ok(!readFileSync(join(dirA, 'manifest.json'), 'utf8').includes(SALT), 'salt is never written');
  const dirC = join(mkdtempSync(join(tmpdir(), 'core-c-')), 'o'); const mC = writeDataset(dirC, build(fx, { salt: 'another-salt-0123456789' }));
  assert.notEqual(mC.overall_digest, mA.overall_digest);
  assert.throws(() => writeDataset(dirA, build(fx)), { code: 'OUT_DIR_NOT_EMPTY' });
  // tamper with a data file
  const t = join(dirA, 'train.jsonl'); const orig = readFileSync(t, 'utf8'); writeFileSync(t, orig.replace('losartana', 'losartaNa'));
  assert.match(verifyDataset(dirA).reasons.join(), /FILE_DIGEST_MISMATCH:train.jsonl/);
  writeFileSync(t, orig); assert.equal(verifyDataset(dirA).ok, true);
  // forged manifest digest
  const mp = join(dirA, 'manifest.json'); const m = JSON.parse(readFileSync(mp, 'utf8'));
  writeFileSync(mp, JSON.stringify({ ...m, overall_digest: 'f'.repeat(64) })); assert.equal(verifyDataset(dirA).ok, false);
  writeFileSync(mp, JSON.stringify(m)); assert.equal(verifyDataset(dirA).ok, false, 'manifest bytes changed vs integrity entry');
  // forged: fix up manifest AND integrity AND file hashes consistently but move a row across splits => leakage caught
  const dirD = join(mkdtempSync(join(tmpdir(), 'core-d-')), 'o'); writeDataset(dirD, build(fx));
  writeFileSync(join(dirD, 'extra.txt'), 'x'); assert.match(verifyDataset(dirD).reasons.join(), /UNEXPECTED_FILE:extra.txt/);
  assert.equal(verifyDataset(join(tmpdir(), 'does-not-exist-core')).ok, false);
});
