import test from 'node:test';
import assert from 'node:assert/strict';
import { runV2, extractMedicacoes, extractPrescricao, extractAlergias, extractAntecedentes, extractExameFisico, extractHda, extractExamesSolicitados, parseDose, mergeInterruptions, findMentions } from '../../core/components/v2/extract.mjs';
import { parseNumberAt, parseFrequency, parseRoute, detectReportedSpeech, NAME_TO_GENERIC } from '../../core/components/v2/lexicon.mjs';
import { attributeSpan } from '../../core/components/v2/attribute.mjs';
import { diarize2 } from '../../core/components/v2/diarize.mjs';

const t = (speaker, text) => [{ speaker, text }];
const meds = (speaker, text) => extractMedicacoes(t(speaker, text));

test('number words parse to digits (compound, decimal, hundreds)', () => {
  const p = (s) => parseNumberAt(s.split(' '), 0);
  assert.deepEqual(p('vinte e cinco'), { value: '25', len: 3 }); assert.deepEqual(p('cento e vinte'), { value: '120', len: 3 }); assert.deepEqual(p('dois e meio'), { value: '2,5', len: 3 });
  assert.deepEqual(p('mil'), { value: '1000', len: 1 }); assert.deepEqual(p('quinhentos'), { value: '500', len: 1 }); assert.equal(p('banana'), null); assert.equal(p('12,5').value, '12,5');
});
test('medications: dose formats (digits, words, unit spelled, "comprimido de", half, unknown, in-utterance correction)', () => {
  const d = (txt) => { const m = meds('paciente', txt).items[0]; return m && `${m.nome}|${m.dose}|${m.unidade}`; };
  assert.equal(d('Tomo losartana 50 mg, uma vez ao dia.'), 'losartana|50|mg');
  assert.equal(d('Tomo losartana cinquenta miligramas todo dia.'), 'losartana|50|mg');
  assert.equal(d('Uso levotiroxina vinte e cinco microgramas em jejum.'), 'levotiroxina|25|mcg');
  assert.equal(d('Tomo losartana um comprimido de 50 mg.'), 'losartana|50|mg');
  assert.equal(d('Tomo clonazepam meio comprimido à noite.'), 'clonazepam|0,5|comprimido');
  assert.equal(d('Tomo clonazepam meio miligramas, 3x ao dia.'), 'clonazepam|0,5|mg');
  assert.equal(d('Tomo enalapril, não lembro a dose.'), 'enalapril|null|null');
  assert.equal(d('Tomo losartana 25 mg, não, espera, 50 mg.'), 'losartana|50|mg');
  assert.equal(d('Tomo captopril 25 mg, não, espera, 12,5 mg.'), 'captopril|12,5|mg');
});
test('medications: brand -> generic (including two-word brand) and spoken-name fuzzy match is flagged', () => {
  assert.equal(meds('paciente', 'Tomo norvasc 5 mg.').items[0].nome, 'anlodipino');
  assert.equal(meds('paciente', 'Tomo puran t4 50 microgramas.').items[0].nome, 'levotiroxina');
  const f = meds('paciente', 'Tomo losartama 50 mg.');
  assert.equal(f.items[0].nome, 'losartana'); assert.ok(f.flags.some((x) => x.code === 'FUZZY_NAME')); assert.ok(f.items[0].confidence < 0.7);
  assert.equal(NAME_TO_GENERIC.get('lasix'), 'furosemida'); assert.equal(findMentions(['paciente', 'pressao', 'medicamento']).length, 0);
});
test('frequency and route normalization', () => {
  assert.equal(parseFrequency('de oito em oito horas'), 'de 8 em 8 horas'); assert.equal(parseFrequency('a cada 12 horas'), 'de 12 em 12 horas'); assert.equal(parseFrequency('2x ao dia'), 'duas vezes ao dia');
  assert.equal(parseFrequency('de manha e de noite'), 'duas vezes ao dia'); assert.equal(parseFrequency('antes de dormir'), 'a noite'); assert.equal(parseFrequency('tres vezes por dia'), 'tres vezes ao dia'); assert.equal(parseFrequency('quando tem dor'), null);
  assert.equal(parseRoute('por via oral'), 'oral'); assert.equal(parseRoute('embaixo da lingua'), 'sublingual'); assert.equal(parseRoute('na veia'), 'intravenosa'); assert.equal(parseRoute('com agua'), null);
  assert.equal(meds('paciente', 'Tomo captopril 25 mg sublingual, tres vezes por dia.').items[0].via, 'sublingual');
});
test('negation polarity: discontinued / never / third-party / hedged are NOT asserted as current medication', () => {
  for (const txt of ['Eu não uso mais losartana.', 'Parei de tomar losartana faz um mês.', 'Nunca tomei losartana.', 'Jamais usei losartana.', 'O médico mandou suspender a losartana.']) { const r = meds('paciente', txt); assert.equal(r.items.length, 0, txt); assert.equal(r.negados[0]?.nome, 'losartana', txt); }
  const third = meds('paciente', 'Minha mãe usa losartana 50 mg, mas eu não tomo.'); assert.equal(third.items.length, 0); assert.equal(third.negados[0].subject, 'third_party');
  const hedged = meds('paciente', 'Acho que tomo furosemida, mas não tenho certeza.'); assert.equal(hedged.items.length, 0); assert.ok(hedged.flags.some((f) => f.code === 'MENTION_HEDGED'));
  assert.equal(meds('acompanhante', 'A mãe dele toma losartana.').items.length, 0);
  assert.equal(meds('paciente', 'Meu marido toma losartana, eu não.').negados[0].nome, 'losartana');
});
test('speaker roles: companion "ela toma" and chart readings are the PATIENT medications; patient kinship is not', () => {
  assert.equal(meds('acompanhante', 'Ela toma losartana 50 mg, todo dia.').items[0].nome, 'losartana');
  assert.equal(meds('enfermeiro', 'Na ficha consta losartana 50 mg, uma vez ao dia.').items[0].nome, 'losartana');
  assert.equal(meds('medico', 'Aqui no cartão consta losartana 50 mg.').items[0].nome, 'losartana');
  assert.equal(meds('medico', 'Está tomando losartana?').items.length, 0);
});
test('reported speech: "ela disse que" frame; third-party report by the patient is flagged, never asserted', () => {
  const f = detectReportedSpeech('ela disse que toma sertralina 50 mg'); assert.equal(f.who, 'ela'); assert.equal(f.content, 'toma sertralina 50 mg');
  assert.equal(detectReportedSpeech('tomo losartana'), null);
  const r = meds('paciente', 'Minha mãe disse que eu tomo atenolol.'); assert.equal(r.items.length, 0); assert.ok(r.flags.some((x) => x.code === 'REPORTED_SPEECH_THIRD_PARTY'));
  assert.equal(meds('acompanhante', 'Ela disse que toma sertralina 50 mg.').items[0].nome, 'sertralina');
  const turns = [{ speaker: 'medico', text: 'Como está?' }, { speaker: 'acompanhante', text: 'Ela disse que toma sertralina 50 mg.' }, { speaker: 'paciente', text: 'Minha mãe usa losartana.' }];
  assert.deepEqual(attributeSpan(turns, 'Ela disse que toma sertralina 50 mg.').reported, { who: 'ela', verb: 'disse', source_role: 'patient' });
  assert.equal(attributeSpan(turns, 'Ela disse que toma sertralina 50 mg.').subject, 'patient'); assert.equal(attributeSpan(turns, 'Minha mãe usa losartana.').subject, 'third_party'); assert.equal(attributeSpan(turns, 'texto inexistente').speaker, null);
  assert.equal(attributeSpan([{ speaker: 'paciente', text: 'O médico disse que devo suspender a losartana.' }], 'O médico disse que devo suspender a losartana.').reported.source_role, 'physician');
});
test('prescriptions only from the physician side; corrections and brands handled', () => {
  const r = extractPrescricao([{ speaker: 'medico', text: 'Vou prescrever plasil 10 mg, de oito em oito horas.' }, { speaker: 'medico', text: 'Receito ibuprofeno 400 mg, não, espera, 600 mg.' }]);
  assert.deepEqual(r.items.map((x) => `${x.nome}|${x.dose}|${x.unidade}|${x.frequencia}`), ['metoclopramida|10|mg|de 8 em 8 horas', 'ibuprofeno|600|mg|null']);
  assert.equal(extractPrescricao(t('paciente', 'Vou passar dipirona 500 mg.')).items.length, 0);
});
test('allergies: present / specific negation / global negation / hedged / third party', () => {
  const a = (s, txt) => extractAlergias(t(s, txt)).items.map((x) => `${x.substancia}|${x.status}`);
  assert.deepEqual(a('paciente', 'Tenho alergia a penicilina.'), ['penicilina|presente']); assert.deepEqual(a('paciente', 'Novalgina me dá alergia.'), ['dipirona|presente']);
  assert.deepEqual(a('paciente', 'Alergia a camarão, não.'), ['camarao|negada']); assert.deepEqual(a('paciente', 'Nego alergias.'), ['qualquer|negada']);   assert.deepEqual(a('acompanhante', 'Ela é alérgica a latex.'), ['latex|presente']); assert.deepEqual(a('paciente', 'Acho que sou alérgico a iodo, mas não tenho certeza.'), []); assert.deepEqual(a('paciente', 'Minha irmã é alérgica a latex.'), []); assert.deepEqual(a('medico', 'Alergia a algum remédio?'), []);
});
test('antecedentes: affirmed vs negated vs family vs hedged vs third-person-about-patient', () => {
  const a = (s, txt) => extractAntecedentes(t(s, txt)).items.map((x) => x.texto);
  assert.deepEqual(a('paciente', 'Sou hipertenso e diabético.'), ['hipertensao', 'diabetes']); assert.deepEqual(a('paciente', 'Pressão alta, não.'), []); assert.deepEqual(a('paciente', 'Tenho pressão alta e nunca tive diabetes.'), ['hipertensao']);
  assert.deepEqual(a('paciente', 'Minha avó tinha pressão alta.'), []); assert.deepEqual(a('paciente', 'Acho que tenho asma, mas não sei dizer.'), []); assert.deepEqual(a('acompanhante', 'Ele tem asma desde criança.'), ['asma']); assert.deepEqual(a('medico', 'Peço glicemia e colesterol total.'), []);
  assert.deepEqual(a('paciente', 'Tenho colesterol alto há 4 anos.'), ['dislipidemia']);
});
test('vitals: spoken numbers, colloquial x10, "por cento" vs "por cento e dez", self-correction', () => {
  const v = (txt) => extractExameFisico(t('medico', txt)).map((x) => `${x.sinal} ${x.valor}`);
  assert.deepEqual(v('Pressão arterial 120 por 80, FC 122, saturação de noventa e sete por cento.'), ['pa 120/80', 'fc 122', 'saturacao 97']);
  assert.deepEqual(v('Pressão tá 13 por 11, temperatura de 36,4 graus.'), ['pa 130/110', 'temperatura 36,4']); assert.deepEqual(v('Pressão cento e vinte por cento e dez.'), ['pa 120/110']);
  assert.deepEqual(v('Pressão 120 por 70, não, 130 por 70.'), ['pa 130/70']); assert.deepEqual(v('temperatura trinta e oito e sete, saturando 94%'), ['temperatura 38,7', 'saturacao 94']); assert.deepEqual(v('sessenta e cinco batimentos por minuto'), ['fc 65']);
});
test('complaint + duration (digits, words, singular, correction, split across sentences)', () => {
  const h = (txt) => extractHda([{ speaker: 'medico', text: 'Desde quando?' }, { speaker: 'paciente', text: txt }]).hda;
  assert.equal(h('Estou com dor de cabeça há três dias.'), 'cefaleia ha 3 dias'); assert.equal(h('Doutor, é tosse. Faz uma semana.'), 'tosse ha 1 semana'); assert.equal(h('Estou com febre há 4 meses, não, espera, 3 meses.'), 'febre ha 3 meses');
  assert.equal(h('É a cabeça rodando, começou há onze meses atrás. Febre não teve.'), 'tontura ha 11 meses'); assert.equal(h('Nada de mais.'), '');
});
test('exam requests: affirmed only, negated "não precisa de" excluded', () => {
  assert.deepEqual(extractExamesSolicitados(t('medico', 'Peço hemograma completo e um eletro.')).map((x) => x.nome), ['hemograma', 'eletrocardiograma']); assert.deepEqual(extractExamesSolicitados(t('medico', 'Não precisa de colesterol total por enquanto.')), []);
});
test('interrupted turns are merged for parsing; fillers and overlap markers do not break dose parsing', () => {
  const turns = [{ speaker: 'paciente', text: 'Tomo losartana 50 —' }, { speaker: 'medico', text: 'Hum. [fala sobreposta]' }, { speaker: 'paciente', text: '… mg, uma vez ao dia.' }];
  assert.equal(mergeInterruptions(turns).length, 2); assert.equal(runV2(turns).medicacoes[0].dose, '50');
  assert.equal(meds('paciente', 'Tomo é... losartana, tipo, 50 mg, mg, de manhã.').items[0].dose, '50');
  assert.equal(parseDose(['50', 'mg']).unidade, 'mg');
});
test('cue diarizer assigns the four roles on a small constructed dialogue', () => {
  const text = 'Bom dia. O que traz o senhor hoje? Triagem: Pressão 120 por 80, FC 70. Estou com tosse há 3 dias. Tem alguma alergia? Nego alergias. Vou prescrever dipirona 500 mg. Obrigado, doutor.';
  const sp = diarize2({ text }).turns.map((x) => x.speaker);
  assert.deepEqual(sp, ['medico', 'medico', 'enfermeiro', 'paciente', 'medico', 'paciente', 'medico', 'paciente']);
});
