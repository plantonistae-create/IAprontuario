const {test}=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../nexa-radar-engine');
global.NexaRadarEngine=engine;
require('../nexa-radar-controller');

test('gastrointestinal questions classify without encoding yes/no as a diagnosis',()=>{
 const context={fields:{hda:'Paciente refere diarreia e náusea.'}};
 const items=new Map(engine.analyze(context).items.map(i=>[i.id,i]));
 for(const id of ['oralTolerance','urineOutput','stoolBlood','giVomiting'])
  assert.ok(['binary','mixed'].includes(items.get(id).response.kind),id);
 assert.equal(items.get('hydration').response.kind,'exam');
 assert.equal(items.get('stoolFrequency').response.unit,'evacuações em 24 h');
 assert.equal(items.get('onset').response.kind,'descriptive');
 const item=items.get('oralTolerance');
 for(const value of ['Sim','Não']){
  const {ledger,context:out}=engine.answer(context,{},item,value,'answer',{write:false});
  assert.deepEqual(out,context);
  assert.equal(ledger.oralTolerance.documented,item.question+' — '+value);
 }
});

test('explicit allergy denial needs unambiguous patient attribution',()=>{
 const question='Médico: Tem alguma alergia?';
 const answer='Não, nenhuma alergia.';
 const known=t=>engine.analyze({transcript:t}).facts.allergies;
 assert.equal(known('Paciente: '+answer).state,'known_absent');
 assert.equal(known(question+'\nPaciente: '+answer).state,'known_absent');
 assert.equal(known(question+'\nAcompanhante: '+answer).state,'unknown');
 assert.equal(known(question+'\nAcompanhante: Acho que sim.\n'+answer).state,'unknown');
 assert.equal(known('Paciente: Não sei se tenho alergia.').state,'unknown');
});

test('reviews survive recalculation and same-owner restore without closing an active finding',()=>{
 let context={fields:{hda:'Paciente com tosse e falta de ar.'}};
 const radar=NexaRadarController.create({context:()=>context,publish(){},apply(){assert.fail('Radar attempted a clinical write')}});
 radar.setOwner('medico-ficticio'); radar.recalculate();
 const id='finding:dyspnea', reason='Revisão sintética; achado permanece ativo.';
 assert.ok(radar.state.alerts.some(a=>a.id===id));
 assert.equal(radar.reviewAlert(id,'curta'),false);
 assert.equal(radar.reviewAlert(id,reason),true);
 context={fields:{...context.fields,sinais_vitais:'SpO2 97%. FR 18.'}};
 radar.recalculate();
 assert.ok(radar.state.alerts.some(a=>a.id===id));
 assert.equal(radar.state.dispositionCaution,true);
 assert.equal(radar.state.alertJournal.find(a=>a.id===id).status,'reviewed');
 const snapshot=radar.snapshot();
 radar.restore(snapshot,'medico-ficticio');
 assert.equal(radar.state.alertJournal.find(a=>a.id===id).status,'reviewed');
 assert.equal(radar.reopenAlert(id),true);
 assert.equal(radar.state.alertJournal.find(a=>a.id===id).status,'active');
 assert.deepEqual(radar.snapshot().clinicalAudit.map(({action,source,reason})=>[action,source,reason]),[
  ['alert_reviewed','physician',reason],['alert_reopened','physician',undefined]
 ]);
});
