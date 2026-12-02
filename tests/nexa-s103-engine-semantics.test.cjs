'use strict';
// S10.3 — engine semantics on SYNTHETIC speech: explicit answers are recognised (no duplicate questions), uncertainty/negation/third-party/prescription are never turned into findings.
const {test}=require('node:test');const assert=require('node:assert/strict');
global.window=global;const E=require('../nexa-radar-engine');
const facts=tr=>E.analyze({fields:{queixa_principal:'x',hda:'x'},transcript:tr}).facts;
const st=(tr,id)=>{const f=facts(tr)[id];return f?f.state:'none'};
const L=(...l)=>l.join('\n');
test('explicit allergy denial is recognised in common wordings (no duplicate essential question)',()=>{
  for(const a of ['Nenhuma.','Nenhuma alergia.','Nenhuma conhecida.','Não tenho alergia.','Não.'])assert.equal(st(L('Médico: Alergias?','Paciente: '+a),'allergies'),'known_absent',a);
  assert.equal(st('Paciente: Nenhuma alergia.','allergies'),'known_absent','stand-alone statement');
});
test('answers still pair across clinician acknowledgements ("Certo", "Hum", "Pode continuar") but not across substantive clinician speech',()=>{
  assert.equal(st(L('Médico: Alergias?','Médico: Certo, entendi.','Paciente: Nenhuma.'),'allergies'),'known_absent');
  assert.equal(st(L('Médico: Dor no peito?','Médico: Hum, e depois?','Paciente: Não.'),'chest'),'known_absent');
  assert.notEqual(st(L('Médico: Alergias?','Médico: Vou examinar o abdome agora.','Paciente: Nenhuma.'),'allergies'),'known_absent','negative control: substantive clinician utterance clears the pending question');
});
test('comorbidity + continuous drug in one sentence are both captured; prescribed or one-off drugs are not continuous medicines',()=>{
  const f=facts(L('Médico: Doenças de base?','Paciente: Hipertensão, tomo losartana 50 mg.'));
  assert.equal(f.comorbidities.state,'known_present');assert.equal(f.medicines.state,'known_present');
  assert.notEqual(st(L('Médico: Usa medicação contínua?','Paciente: Tomei ibuprofeno ontem.'),'medicines'),'known_present','one-off intake is not continuous use');
  assert.notEqual(st(L('Médico: Vou prescrever prednisona 40 mg por cinco dias.','Paciente: Certo.'),'medicines'),'known_present','prescription in the consultation is not continuous medication');
});
test('uncertainty, silence and "not measured" never become negative findings',()=>{
  assert.equal(st(L('Médico: Teve febre?','Paciente: Acho que tive, mas não medi.'),'fever'),'unknown');
  assert.notEqual(st(L('Médico: Irradia para a perna?','Paciente: Não sei dizer, às vezes formiga.'),'limb'),'known_absent');
  assert.notEqual(st(L('Médico: Alergias?','Paciente: Não sei.'),'allergies'),'known_absent');
  assert.notEqual(st(L('Médico: Alergias?'),'allergies'),'known_absent','a clinician question alone is not evidence');
  assert.equal(st(L('Médico: Alergias?','Paciente: Alergia a dipirona.'),'allergies'),'known_present');
});
test('third-party history and companion speech are not attributed to the patient as a negative/positive finding',()=>{
  assert.notEqual(st('Paciente: Minha mãe tem diabetes.','comorbidities'),'known_present');
  assert.notEqual(st(L('Médico: Dor no peito?','Acompanhante: Não.'),'chest'),'known_present');
});
