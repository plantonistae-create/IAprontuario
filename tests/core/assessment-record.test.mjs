import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import consulta from '../../nexa-modo-consulta.js';
import { buildAssessmentRecord } from '../../core/radar/assessment.mjs';
import { validateAssessmentRecord, ASSESSMENT_RECORD_VERSION } from '../../core/schemas/assessment-record.mjs';

const fixtures = JSON.parse(readFileSync(new URL('../../core/fixtures/assessment-speech.json', import.meta.url), 'utf8'));
const scope = { professionalId: 'invented-professional', consultId: 'invented-consult', salt: 'invented-salt-for-tests' };
const at = '2026-12-28T10:00:00Z';
function metadata(id) {
  const fixture = fixtures.cases.find(x => x.id === id);
  const speech = fixture.hipoteses.length > 0;
  const items = speech ? fixture.hipoteses : fixture.sintomas;
  return {
    assessment_reviews: [{
      at, actor_user_id: scope.professionalId, action: speech ? 'spoken_assessment_recognized' : 'complaint_symptoms_prefilled',
      confirmed: false, source: consulta.VERSAO, previous_cids: [], resulting_cids: items.map(x => x.cid),
      ...(speech ? { speaker_labelled: items.map(x => x.medico) } : {}),
    }],
    hypothesisReview: {
      status: 'pending', ai: '', final: '', cid: '', source: speech ? 'speech_recognized' : 'complaint_symptoms',
      cid_automatico: speech ? 'fala' : 'sintoma', diagnosticos: items.map(({ nome, cid }) => ({ nome, cid })),
    },
  };
}
const build = (meta, previous = null) => buildAssessmentRecord({ meta, previous, ...scope });

test('invented speech fixtures reproduce both local recognizers', () => {
  assert.equal(fixtures.recognizer_version, consulta.VERSAO);
  for (const fixture of fixtures.cases) {
    assert.deepEqual(consulta.ouvirHipoteses(fixture.fala), fixture.hipoteses, fixture.id);
    assert.deepEqual(consulta.ouvirSintomas(fixture.queixa, fixture.fala), fixture.sintomas, fixture.id);
  }
});

for (const [id, origem, itens, attributed] of [
  ['certainty', 'speech_recognized', [{ nome: 'Pneumonia', cid: 'J18.9', interrogado: false }], true],
  ['doubt', 'speech_recognized', [{ nome: 'Dengue', cid: 'A90', interrogado: true }], true],
  ['symptoms-only', 'complaint_symptoms', [{ nome: 'Coriza', cid: null, interrogado: false }, { nome: 'Odinofagia', cid: 'R07.0', interrogado: false }], null],
  ['unlabelled', 'speech_recognized', [{ nome: 'Gastrite', cid: 'K29.7', interrogado: false }], false],
]) {
  test(id, () => {
    const meta = metadata(id), original = structuredClone(meta);
    const record = build(meta);
    assert.deepEqual(meta, original);
    assert.equal(record.schema_version, ASSESSMENT_RECORD_VERSION);
    assert.deepEqual(record.history, [{ seq: 1, at, origem, itens, confirmado: false, fala_atribuida_ao_medico: attributed, versao_reconhecedor: consulta.VERSAO, revisa: null }]);
    assert.equal(validateAssessmentRecord(record).ok, true);
    assert.equal(record.eligibility.evaluation, false);
    assert.equal(record.eligibility.training, false);
    assert.ok(!JSON.stringify(record).includes(scope.professionalId));
    assert.ok(!JSON.stringify(record).includes(scope.consultId));
  });
}

test('physician correction appends; incomplete legacy history fails closed', () => {
  const meta = metadata('doubt'), earlier = build(meta), original = structuredClone(earlier);
  meta.assessment_reviews.push({ at: '2026-12-28T10:01:00Z', actor_user_id: scope.professionalId, action: 'physician_diagnoses_changed', source: 'commercial41', previous_cids: ['A90'], resulting_cids: ['B34.9'] });
  Object.assign(meta.hypothesisReview, { status: 'altered', source: 'physician_free_text_cid', cid_automatico: '', diagnosticos: [{ nome: 'Virose', cid: 'B34.9' }] });
  assert.throws(() => build(meta), /HISTORY_UNAVAILABLE/);
  const corrected = build(meta, earlier);
  assert.deepEqual(earlier, original);
  assert.deepEqual(corrected.history[0], earlier.history[0]);
  assert.deepEqual(corrected.history[1], { seq: 2, at: meta.assessment_reviews[1].at, origem: 'physician_manual', itens: [{ nome: 'Virose', cid: 'B34.9', interrogado: false }], confirmado: false, fala_atribuida_ao_medico: null, versao_reconhecedor: null, revisa: 1 });
  assert.deepEqual(build(meta, corrected), corrected);
  meta.assessment_reviews[0].resulting_cids = ['J18.9'];
  assert.throws(() => build(meta, corrected), /HISTORY_MISMATCH/);
});

test('rejects automatic confirmation, heard sentence and free-text item', () => {
  for (const id of ['certainty', 'symptoms-only']) {
    const meta = metadata(id), record = build(meta);
    record.history[0].confirmado = true;
    assert.equal(validateAssessmentRecord(record).ok, false);
    meta.assessment_reviews[0].confirmed = true;
    assert.throws(() => build(meta), /PROVENANCE_INVALID/);
  }
  const meta = metadata('certainty'), record = build(meta);
  record.history[0].frase = 'É pneumonia.';
  assert.equal(validateAssessmentRecord(record).ok, false);
  meta.hypothesisReview.diagnosticos[0].frase = 'É pneumonia.';
  assert.throws(() => build(meta), /ITEM_INVALID/);
  delete meta.hypothesisReview.diagnosticos[0].frase;
  meta.hypothesisReview.diagnosticos[0].nome = 'É pneumonia.';
  assert.throws(() => build(meta), /RECORD_INVALID/);
});

test('events that carry their items rebuild the whole history without a prior record', () => {
  const meta = metadata('doubt'), first = meta.hypothesisReview.diagnosticos;
  meta.assessment_reviews[0].itens = structuredClone(first);
  const next = [{ nome: 'Dengue', cid: 'A90' }];
  meta.assessment_reviews.push({ at: '2026-12-28T10:01:00Z', actor_user_id: scope.professionalId, action: 'physician_diagnoses_changed', source: 'commercial41', previous_cids: ['A90'], resulting_cids: ['A90'], itens: next });
  Object.assign(meta.hypothesisReview, { cid_automatico: '', diagnosticos: next });
  const h = build(meta).history;
  assert.deepEqual(h.map(x => [x.origem, x.itens[0].interrogado]), [['speech_recognized', true], ['physician_manual', false]], 'the earlier doubt survives');
  meta.assessment_reviews[1].itens = [{ nome: 'Dengue', cid: 'A91' }];
  assert.throws(() => build(meta), /HISTORY_MISMATCH/);
});
