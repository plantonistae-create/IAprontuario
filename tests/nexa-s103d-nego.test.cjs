'use strict';
// S10.3d — "Nego febre" (first-person denial) was read as fever PRESENT (false positive). Independent confirmation of the Codex finding; general fix + negative controls. Synthetic.
const {test}=require('node:test');const assert=require('node:assert/strict');global.window=global;const E=require('../nexa-radar-engine');
const st=(t,c='fever')=>E.analyze({fields:{queixa_principal:'x',hda:'x'},transcript:t}).facts[c]?.state;
test('first-person denial is absent, never present (lists and adversatives keep their own polarity)',()=>{
  assert.equal(st('Paciente: Nego febre.'),'known_absent');assert.equal(st('Paciente: Eu nego febre.'),'known_absent');
  assert.equal(st('Paciente: Nego febre e falta de ar.','respiratory'),'known_absent');
  assert.equal(st('Paciente: Nego febre, mas tenho falta de ar.','respiratory'),'known_present');
  assert.equal(st('Paciente: Nego febre, mas tenho falta de ar.'),'known_absent');
});
test('negative controls: "não nego", conditionals, questions, clinician/companion/relative speech never document a denial',()=>{
  assert.equal(st('Paciente: Não nego febre.'),'known_present');assert.equal(st('Paciente: Nunca nego febre.'),'known_present');
  assert.notEqual(st('Paciente: Nego febre se não medir.'),'known_absent');assert.equal(st('Paciente: Nego febre?'),'not_asked');
  assert.notEqual(st('Médico: Nego febre.'),'known_absent');assert.notEqual(st('Acompanhante: Nego febre.'),'known_absent');assert.equal(st('Paciente: Minha mãe nega febre.'),'not_asked');
  assert.equal(st('Paciente: Tenho febre.'),'known_present');
});
test('denial then affirmation in separate turns raises a contradiction instead of silently picking one',()=>{
  const a=E.analyze({fields:{queixa_principal:'x',hda:'x'},transcript:'Paciente: Tenho tosse.\nPaciente: Nego febre.\nPaciente: Tenho febre.'});
  assert.equal(a.facts.fever.conflict,true);assert.ok(a.items.some(i=>i.id==='conflict:fever'));
});
