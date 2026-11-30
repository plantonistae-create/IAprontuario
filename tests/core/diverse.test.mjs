import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateDiverse, diverseRecordsJsonl, diverseGoldJsonl, words, doseWords, DIVERSE_COUNT, NEAR_DUP_COUNT } from '../../core/fixtures/diverse/generate-diverse.mjs';
import { loadDiverse, DIVERSE_DIR } from '../../core/fixtures/diverse/load.mjs';
import { validateCaptureRecord } from '../../core/schemas/capture-record.mjs';
import { scanRecord } from '../../core/dataset/pii.mjs';
import { dedupe } from '../../core/dataset/dedupe.mjs';
import { sha256 } from '../../core/lib/util.mjs';
import { compareDiversity, diversityMetrics } from '../../core/eval/diversity.mjs';
import { COMPLAINTS, MEDS, RX, ANTECEDENTES, EXAMS, FILLERS } from '../../core/fixtures/diverse/catalog.mjs';
import { loadFixtures } from './helpers.mjs';

const D = loadDiverse();

test('diverse fixtures: >= 300 records, byte-identical to a fresh seeded regeneration, digests pinned', () => {
  assert.ok(D.records.length >= 300); assert.equal(D.records.length, DIVERSE_COUNT); assert.equal(D.gold.length, D.records.length);
  assert.equal(readFileSync(join(DIVERSE_DIR, 'diverse-consultations.jsonl'), 'utf8'), diverseRecordsJsonl());
  assert.equal(readFileSync(join(DIVERSE_DIR, 'diverse-gold.jsonl'), 'utf8'), diverseGoldJsonl());
  const pins = readFileSync(join(DIVERSE_DIR, 'diverse-consultations.sha256'), 'utf8');
  assert.ok(pins.includes(D.digests.records) && pins.includes(D.digests.gold));
  assert.notEqual(diverseRecordsJsonl('other-seed', 40), diverseRecordsJsonl('nexa-s79-diverse', 40));
  assert.equal(D.digests.records, sha256(readFileSync(join(DIVERSE_DIR, 'diverse-consultations.jsonl'), 'utf8')));
});
test('diverse fixtures: strict schema, no PII hits, unique ids, no exact duplicates, all synthetic', () => {
  assert.equal(new Set(D.records.map((r) => r.record_id)).size, D.records.length);
  for (const r of D.records) { const v = validateCaptureRecord(r); assert.equal(v.ok, true, `${r.record_id} ${JSON.stringify(v.errors?.slice(0, 2))}`); assert.deepEqual(scanRecord(r), [], r.record_id); assert.equal(r.synthetic, true); assert.equal(r.source_policy, 'synthetic'); }
  assert.deepEqual(dedupe(D.records).exact, []);
});
test('diverse fixtures: real variety (specialties, speakers 2-4, roles, dialects, formats)', () => {
  const spec = new Set(D.gold.map((g) => g.specialty)), dia = new Set(D.gold.map((g) => g.dialect));
  assert.ok(spec.size >= 10, `specialties ${spec.size}`); assert.equal(dia.size, 4);
  const sp = D.records.map((r) => new Set(r.turns.map((t) => t.speaker)).size);
  for (const n of [2, 3, 4]) assert.ok(sp.filter((x) => x === n).length >= 10, `records with ${n} speakers`);
  assert.ok(sp.every((n) => n >= 2 && n <= 4));
  const roles = new Set(D.records.flatMap((r) => r.turns.map((t) => t.speaker)));
  for (const role of ['medico', 'paciente', 'acompanhante', 'enfermeiro']) assert.ok(roles.has(role), role);
  const sum = (k) => D.gold.reduce((s, g) => s + g.features[k], 0), fmt = new Set(D.gold.flatMap((g) => g.features.dose_format));
  for (const [k, min] of [['correction', 30], ['hedge', 15], ['brand', 60], ['words_numbers', 60], ['interruption', 20], ['overlap', 5], ['disfluency', 100], ['negation', 100], ['third_person', 20]]) assert.ok(sum(k) >= min, `${k}=${sum(k)} < ${min}`);
  for (const f of ['digits', 'words', 'half', 'unknown', 'comprimido_de', 'unit_spelled']) assert.ok(fmt.has(f), f);
  assert.ok(D.records.some((r) => /de 8 em 8 horas|de oito em oito horas|a cada oito horas/.test(r.text)) && D.records.some((r) => /meio comprimido/.test(r.text)));
  assert.ok(D.records.some((r) => /não, espera/.test(r.text)) && D.records.some((r) => /\[fala sobreposta\]/.test(r.text)));
  assert.ok(D.records.some((r) => FILLERS.some((f) => r.text.includes(f))));
  assert.ok(COMPLAINTS.length >= 25 && MEDS.length >= 15 && RX.length >= 10 && ANTECEDENTES.length >= 8 && EXAMS.length >= 10);
});
test('number words and dose words (pt-BR)', () => {
  assert.equal(words(130), 'cento e trinta'); assert.equal(words(50), 'cinquenta'); assert.equal(words(100), 'cem'); assert.equal(words(97), 'noventa e sete'); assert.equal(words(1, true), 'uma'); assert.equal(words(1000), 'mil');
  assert.equal(doseWords('2,5'), 'dois e meio'); assert.equal(doseWords('0,5'), 'meio'); assert.equal(doseWords('12,5'), 'doze e meio'); assert.equal(doseWords('7,3'), null);
});
test('gold sidecar is consistent with labels and turns (speaker attribution ground truth)', () => {
  for (const r of D.records) {
    const g = D.goldById.get(r.record_id); assert.ok(g, r.record_id);
    for (const f of g.facts) { assert.ok(f.turn >= 0 && f.turn < r.turns.length, `${r.record_id} turn range`); assert.equal(r.turns[f.turn].speaker, f.speaker, `${r.record_id} fact ${f.section}:${f.key}`); assert.ok(['affirmed', 'negated', 'hedged'].includes(f.polarity)); assert.ok(['patient', 'third_party'].includes(f.subject)); }
    const aff = (s) => g.facts.filter((f) => f.section === s && f.polarity === 'affirmed').map((f) => f.key).sort();
    assert.deepEqual(aff('medicacoes').filter((k) => k !== 'nenhum').sort(), r.labels.medicacoes.map((m) => `${m.nome}|${m.dose ?? ''}|${m.unidade ?? ''}`).sort(), r.record_id);
    assert.deepEqual(aff('prescricao'), r.labels.prescricao.map((m) => `${m.nome}|${m.dose ?? ''}|${m.unidade ?? ''}`).sort());
    assert.deepEqual(aff('antecedentes'), [...r.labels.antecedentes].sort());
    assert.deepEqual(aff('exame_fisico'), [...r.labels.exame_fisico].sort());
    // hedged / negated facts must NEVER be positive labels
    for (const f of g.facts.filter((x) => x.polarity === 'hedged' && x.section === 'medicacoes')) assert.ok(!r.labels.medicacoes.some((m) => m.nome === f.key), 'hedged med leaked into labels');
    for (const f of g.facts.filter((x) => x.polarity === 'negated' && x.section === 'antecedentes')) assert.ok(!r.labels.antecedentes.includes(f.key));
    assert.equal(g.turn_count, r.turns.length); assert.deepEqual(g.speakers, [...new Set(r.turns.map((t) => t.speaker))].sort());
  }
  assert.ok(D.gold.some((g) => g.facts.some((f) => f.polarity === 'hedged')) && D.gold.some((g) => g.facts.some((f) => f.polarity === 'negated')) && D.gold.some((g) => g.facts.some((f) => f.subject === 'third_party')));
  assert.ok(D.gold.some((g) => g.facts.some((f) => f.speaker === 'acompanhante')) && D.gold.some((g) => g.facts.some((f) => f.speaker === 'enfermeiro')));
});
test('ASR-noise variants: same structure, changed text, critical corruption present', () => {
  let changed = 0, negDrops = 0;
  for (const r of D.records) for (const lvl of ['low', 'high']) {
    const n = D.goldById.get(r.record_id).noisy[lvl]; assert.equal(n.length, r.turns.length); n.forEach((t, i) => { assert.equal(t.speaker, r.turns[i].speaker); assert.ok(t.text.length > 0); });
    if (lvl === 'high' && n.map((t) => t.text).join(' ') !== r.text) changed++;
    if (lvl === 'high') negDrops += (r.text.match(/\bnão\b/g) ?? []).length - (n.map((t) => t.text).join(' ').match(/\bnão\b/g) ?? []).length;
  }
  assert.ok(changed / D.records.length > 0.95, `changed ${changed}`); assert.ok(negDrops > 20, `negation drops ${negDrops}`);
});
test('near-duplicate injection: NEAR_DUP_COUNT re-ingested consultations under other groups', () => {
  const nd = D.gold.filter((g) => g.near_dup_of); assert.equal(nd.length, NEAR_DUP_COUNT);
  for (const g of nd) { const a = D.records.find((r) => r.record_id === g.record_id), b = D.records.find((r) => r.record_id === g.near_dup_of); assert.notEqual(a.group_id, b.group_id); assert.notEqual(a.text, b.text); }
  assert.equal(dedupe(D.records, { threshold: 0.5 }).pairs.length >= NEAR_DUP_COUNT, true);
  assert.equal(generateDiverse('s', 60, 0).records.length, 60);
});
test('TEMPLATE DIVERSITY: diverse set has far more distinct sentence skeletons than the 48 template fixtures (equal size)', () => {
  const T = loadFixtures(), mask = [...COMPLAINTS.flatMap((c) => [c.canon, ...c.spoken]), ...ANTECEDENTES.map((a) => a.canon), ...MEDS.flatMap((m) => m.brands), ...RX.flatMap((m) => m.brands), 'dor', 'cabeca', 'tosse', 'tontura', 'cansaco', 'enjoo', 'hipertensao', 'diabetes', 'gastrite', 'asma', 'enxaqueca', 'hipotireoidismo'];
  const c = compareDiversity(T, D.records, { maskVocab: mask });
  assert.equal(c.equal_size_records, 48);
  assert.ok(c.gain.distinct_skeletons >= 3, `skeleton gain ${c.gain.distinct_skeletons}`); assert.ok(c.gain.skeletons_per_record >= 3); assert.ok(c.diverse.distinct_sentence_ratio > c.template.distinct_sentence_ratio * 1.5);
  assert.ok(c.diverse.vocab_size > c.template.vocab_size * 1.5, 'vocab'); assert.ok(c.diverse.skeleton_distinct_4 > c.template.skeleton_distinct_4 * 2);
  assert.deepEqual(Object.keys(c.template.speaker_count_histogram), ['2']); assert.ok(Object.keys(diversityMetrics(D.records).speaker_count_histogram).length === 3);
});
