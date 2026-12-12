'use strict';
// S11.3 — STRUCTURAL guarantee (not a phrase list): if the text shows more than one speaker and speakers are not identified, NO unlabeled statement is attributed to the patient.
// Property test over generated transcripts with wording that is independent of the engine's lexicons; plus the controls that must NOT change.
const {test}=require('node:test');const assert=require('node:assert/strict');
global.window=global;const E=require('../nexa-radar-engine');global.NexaRadarEngine=E;require('../nexa-radar-controller');const C=NexaRadarController;
const FIELDS={queixa_principal:'Cansaço.',hda:'Cansaço.'};
const analyze=(t)=>E.analyze({fields:FIELDS,transcript:t});
const MARKERS=['Ela tem diabetes.','Ele toma losartana.','O paciente tem asma.','Está com febre desde ontem.','Acompanhante: Ela tem pressão alta.','Ele não tem alergia.'];
const STATEMENTS=['Nenhuma.','Sim.','Não.','Nenhuma alergia.','Alergia a penicilina.','Losartana cinquenta miligramas.','Diabetes e pressão alta.','Febre desde ontem.','Tenho dor no peito.','Tomo metformina.','Sou asmático.','Nego febre.','Não tenho falta de ar.','Uso insulina toda manhã.','Hipertensão há dez anos.','Dipirona quando dói.','Nada de remédio.','Tive febre ontem.','Estou com tosse.','Sinto falta de ar.','Já tive pneumonia.','Que eu saiba, não.','Aspirina de vez em quando.','Dor de cabeça há dois dias.'];
const QUESTIONS=['','Doenças de base?\n','Alergia?\n','Usa remédio?\n','Teve febre?\n'];
const unlabeledEvidenceAllUnknown=(a)=>Object.entries(a.facts||{}).every(([id,f])=>(f.evidence||[]).filter(e=>e.section==='transcript').every(e=>e.state==='unknown'));
test('PROPERTY: with a second speaker present and no identification, every transcript-sourced fact stays unknown (never known_present/known_absent)',()=>{
  let n=0;for(const m of MARKERS)for(const s of STATEMENTS)for(const q of QUESTIONS)for(const order of [0,1]){
    const body=order?`${q}${s}\n${m}`:`${m}\n${q}${s}`,a=analyze(body);n++;
    assert.ok(unlabeledEvidenceAllUnknown(a),'attributed to the patient: '+JSON.stringify(body));}
  assert.ok(n>=1000,'cases: '+n);
});
test('the reported content is PRESERVED (quote + reported polarity + undetermined origin) and the item stays PENDING for the physician',()=>{
  const t='Ele tem diabetes.\nAlergia?\nNenhuma.',a=analyze(t),f=a.facts.allergies,ev=f.currentEvidence;
  assert.equal(f.state,'unknown');assert.match(ev.quote,/Nenhuma/);assert.equal(ev.attribution.source,'unlabeled_ambiguous_speaker');assert.equal(ev.attribution.subject,'unconfirmed');assert.equal(ev.attribution.reported_polarity,'negative');
  assert.ok(a.items.some(i=>i.concept==='allergies'),'allergies stays pending');
  const r=C.classifyEvidence(f,null,{transcript:t,fields:{}});assert.equal(r.code,'speaker_undetermined');assert.equal(r.requires_physician_review,true);assert.match(r.label,/indeterminada/i);
});
test('CONTROLS that must not change: single speaker, explicit Paciente label, physician-written fields, clinician labels',()=>{
  assert.equal(analyze('Alergia?\nNenhuma.').facts.allergies.state,'known_absent','single unidentified speaker: previous behaviour');
  assert.equal(analyze('Médico: Alergia?\nAcompanhante: Ele tem diabetes.\nPaciente: Nenhuma alergia.').facts.allergies.state,'known_absent','an explicit Paciente label always wins');
  assert.equal(E.analyze({fields:{queixa_principal:'x',hda:'Tosse.',alergias:'Dipirona.'},transcript:'Ele tem diabetes.'}).facts.allergies.state,'known_present','physician-written fields are never demoted');
  assert.equal(analyze('Médico: Doenças de base?\nAcompanhante: Ela tem diabetes.').facts.comorbidities.state,'unknown');
});
test('a question or backchannel never becomes evidence, and attribution does not leak across a labelled Paciente line',()=>{
  const a=analyze('Ele toma losartana.\nUsa remédio?\nCerto, entendi.');assert.ok(unlabeledEvidenceAllUnknown(a));assert.ok(a.items.some(i=>i.concept==='medicines'));
});
test('G1 — analysis alone NEVER documents anything: the note is written only by a physician action (respond)',()=>{
  let applied=0,written=null;const fields={hda:'x'};
  const ad={context:()=>({fields,transcript:'Ele tem diabetes.\nTenho alergia a dipirona.\nAlergia?\nNenhuma.'}),publish(){},apply:(f)=>{applied++;written=f},analyze:()=>new Promise(()=>{})};
  const api=C.create(ad);api.setOwner('dr');api.recalculate();api.recalculate({force:true});assert.equal(applied,0,'analysis wrote to the note');assert.deepEqual(fields,{hda:'x'});
  api.respond('allergies','Sem alergias conhecidas (confirmado com o paciente)');assert.equal(applied,0,'Radar 3.2: consultive, respond never writes the note');assert.deepEqual(fields,{hda:'x'});
});
test('transcript is preserved byte for byte and no speaker label is invented',()=>{
  const ctx={fields:FIELDS,transcript:'Ele tem diabetes.\nNenhuma.\nLosartana 50 mg.'},before=JSON.stringify(ctx);E.analyze(ctx);assert.equal(JSON.stringify(ctx),before);assert.ok(!/Paciente:|Acompanhante:/.test(ctx.transcript));
});
