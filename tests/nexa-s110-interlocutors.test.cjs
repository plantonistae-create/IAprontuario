'use strict';
// S11.0 — multi-interlocutor attribution. Production transcripts have NO speaker label: a third-person report is never the patient's own finding, is never dropped, is attributed explicitly and asks for confirmation.
const {test}=require('node:test');const assert=require('node:assert/strict');const path=require('path');
global.window=global;global.NexaRadarEngine=require('../nexa-radar-engine');require('../nexa-radar-controller');
const {evaluate}=require('../scripts/s103c-heldout-eval.cjs');const E=NexaRadarEngine,C=NexaRadarController;

// S11.3 policy: when a companion also speaks and speakers are not identified, an unlabeled CONFIRMATION by "the patient" is not auto-attributed -> 'unknown' (conservative, never a wrong polarity).
const POLICY_UNKNOWN=new Set(['i06_patient_confirms_after_companion','u11_patient_confirms_denial']);
const policyOk=r=>r.false_negatives===0&&r.false_positives===0&&r.rows.every(x=>x.ok||(POLICY_UNKNOWN.has(x.case)&&x.got==='unknown'));

const analyze=(t,f={queixa_principal:'Cansaço.',hda:'Cansaço.'})=>E.analyze({fields:f,transcript:t});
test('multi-interlocutor set: zero manufactured findings (unlabeled and labelled forms)',()=>{
  const r=evaluate(require('./fixtures/s110-interlocutors.cjs'),path.resolve(__dirname,'../nexa-radar-engine.js'));
  assert.equal(r.false_negatives,0);assert.equal(r.false_positives,0);assert.ok(policyOk(r),JSON.stringify(r.rows.filter(x=>!x.ok)));
});
test('origin / subject / content are separate: the report keeps its quote, reported polarity and an UNCONFIRMED subject (information is not discarded)',()=>{
  const a=analyze('Doenças de base?\nEla tem diabetes e pressão alta.'),ev=a.facts.comorbidities.currentEvidence;
  assert.equal(a.facts.comorbidities.state,'unknown');assert.match(ev.quote,/diabetes e press/i);
  assert.deepEqual(ev.attribution,{source:'unlabeled_third_party',subject:'unconfirmed',reported_polarity:'affirmative'});
  const n=analyze('Alergia?\nEle não tem nenhuma alergia.').facts.allergies.currentEvidence;assert.equal(n.attribution.reported_polarity,'negative');assert.equal(analyze('Alergia?\nEle não tem nenhuma alergia.').facts.allergies.state,'unknown');
  const l=analyze('Médico: Doenças de base?\nAcompanhante: Ela tem diabetes.').facts.comorbidities.currentEvidence;assert.equal(l.attribution.source,'companion');
});
test('controller labels it "Relato de terceiro" and requires physician review; the labelled companion path is unchanged',()=>{
  const ctx=t=>({transcript:t,fields:{}});
  const f=analyze('Doenças de base?\nEla tem diabetes e pressão alta.').facts.comorbidities,r=C.classifyEvidence(f,null,ctx('Doenças de base?\nEla tem diabetes e pressão alta.'));
  assert.equal(r.code,'reported_by_third_party');assert.equal(r.requires_physician_review,true);assert.match(r.label,/terceiro/i);
  const f2=analyze('Médico: Doenças de base?\nAcompanhante: Ela tem diabetes.').facts.comorbidities,t2='Médico: Doenças de base?\nAcompanhante: Ela tem diabetes.';
  assert.equal(C.classifyEvidence(f2,null,ctx(t2)).code,'reported_by_companion');
});
test('physician confirmation remains possible: a written answer documents the fact and the review requirement ends',()=>{
  const ctx={transcript:'Doenças de base?\nEla tem diabetes.',fields:{comorbidades:'Diabetes mellitus (confirmado com o paciente).'}};
  const f=analyze(ctx.transcript).facts.comorbidities;assert.notEqual(f.state,'known_present','before confirmation the engine does not assert it');
  const r=C.classifyEvidence({...f,state:'known_present'},{action:'answer',documented:'Diabetes mellitus (confirmado com o paciente).',section:'comorbidades'},ctx);assert.equal(r.code,'confirmed_by_physician');
});
test('negative controls: first-person patient speech, labelled doctor speech and family history keep their previous semantics',()=>{
  assert.equal(analyze('Doenças de base?\nTenho hipertensão e tomo losartana.').facts.comorbidities.state,'known_present');
  assert.equal(analyze('Médico: O paciente tem hipertensão.').facts.comorbidities.state,'not_asked','a LABELLED clinician statement is unchanged (documents nothing here)');
  assert.notEqual(analyze('Alguém na família tem asma?\nMinha mãe tem asma.').facts.comorbidities.state,'known_present');
  assert.equal(analyze('Febre?\nTenho febre desde ontem.').facts.fever.state,'known_present');
  assert.equal(analyze('Febre?\nNego febre.').facts.fever.state,'known_absent');
});
test('the original transcript is preserved byte-for-byte (the engine never rewrites or relabels it)',()=>{
  const ctx={fields:{queixa_principal:'x',hda:'x'},transcript:'Doenças de base?\nEla tem diabetes.\nEle toma losartana 50 mg.'},before=JSON.stringify(ctx);E.analyze(ctx);assert.equal(JSON.stringify(ctx),before);
  assert.ok(!/Acompanhante:|Paciente:/.test(ctx.transcript),'no speaker label was invented');
});
test('a third-person report never silences an essential question or a safety gap',()=>{
  const a=analyze('Alergia?\nEle não tem nenhuma alergia.');assert.ok(a.items.some(i=>i.concept==='allergies'),'allergies stays pending until the physician confirms');
});
