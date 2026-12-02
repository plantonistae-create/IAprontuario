'use strict';
// S11.1 follow-up (separate branch, NOT part of the frozen PR #204): third-person verbs WITHOUT a pronoun ("Vive tomando losartana") are third-party reports, not the patient's own medication.
// The unseen set S111-unseen first-run on the frozen engine was 11/12 (this case = 1 false positive); this branch fixes it. Post-fix numbers are NOT independent (fixed after seeing the case).
const {test}=require('node:test');const assert=require('node:assert/strict');const path=require('path');
const {evaluate}=require('../scripts/s103c-heldout-eval.cjs');const eng=path.resolve(__dirname,'../nexa-radar-engine.js');
global.window=global;const E=require('../nexa-radar-engine');const st=(t,c)=>E.analyze({fields:{queixa_principal:'x',hda:'x'},transcript:t}).facts[c]?.state;
test('S111-unseen: zero manufactured findings after the hardening (S11.3 policy: the patient confirmation after a companion is conservative)',()=>{const r=evaluate(require('./fixtures/s111-interlocutors-unseen.cjs'),eng);assert.equal(r.false_positives,0);assert.equal(r.false_negatives,0);assert.ok(r.rows.every(x=>x.ok||(x.case==='u11_patient_confirms_denial'&&x.got==='unknown')),JSON.stringify(r.rows.filter(x=>!x.ok)));});
test('negative controls: first-person forms and first-person denials are unchanged',()=>{
  assert.equal(st('Usa remédio?\nVivo tomando losartana.','medicines'),'known_present');
  assert.equal(st('Doenças?\nSou hipertenso.','comorbidities'),'known_present');
  assert.equal(st('Usa remédio?\nCostumo tomar losartana 50 mg.','medicines'),'known_present');
});
test('third-person conjugations without a pronoun stay unknown (reported by a third party)',()=>{
  for(const [t,c] of [['Usa remédio?\nVive tomando losartana, doutor.','medicines'],['Usa remédio?\nCostuma tomar metformina.','medicines'],['Doenças?\nÉ diabético e hipertenso.','comorbidities']])assert.equal(st(t,c),'unknown',t);
});
