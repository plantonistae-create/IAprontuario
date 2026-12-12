'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
global.NexaRadarEngine=require('../nexa-radar-engine');
require('../nexa-radar-controller');

function clock(){
  const original={now:Date.now,setTimeout:global.setTimeout,clearTimeout:global.clearTimeout};
  let now=0,nextId=0;const pending=new Map();
  Date.now=()=>now;
  global.setTimeout=(fn,delay=0)=>{const id=++nextId;pending.set(id,{at:now+Number(delay),fn});return id};
  global.clearTimeout=id=>pending.delete(id);
  return {
    tick(ms){const end=now+ms;for(;;){
      const due=[...pending].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];
      if(!due)break;now=due[1].at;pending.delete(due[0]);due[1].fn();
    }now=end},
    restore(){Date.now=original.now;global.setTimeout=original.setTimeout;global.clearTimeout=original.clearTimeout}
  };
}
function setup(){
  let context={fields:{hda:'Paciente: Tenho falta de ar.'},transcript:''};
  const calls=[];
  const adapter={context:()=>context,publish(){},apply:fields=>{context={...context,fields}},
    analyze:(input,signal)=>new Promise((resolve,reject)=>calls.push({input,signal,resolve,reject}))};
  const radar=NexaRadarController.create(adapter);radar.setOwner('synthetic-doctor');
  return {radar,calls,set:value=>{context=value}};
}

test('identical updates cannot postpone the first analysis or create duplicate calls',async()=>{
  const timer=clock();try{
    const {radar,calls}=setup();
    radar.recalculate({remote:true});
    for(let i=0;i<12;i++){timer.tick(100);radar.recalculate({remote:true})}
    timer.tick(300);
    assert.equal(calls.length,1,'unchanged UI updates must not postpone the first clinical analysis');
    calls[0].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    radar.recalculate({remote:true});timer.tick(2000);
    assert.equal(calls.length,1,'ACK of unchanged context must prevent a second request');
    radar.reset();
  }finally{timer.restore()}
});

test('append-only speech queues one fresh analysis; red flags and changed fields remain immediate',async()=>{
  const timer=clock();try{
    const {radar,calls,set}=setup();
    radar.recalculate({remote:true});timer.tick(1500);assert.equal(calls.length,1);
    set({fields:{hda:'Paciente: Tenho falta de ar.'},transcript:'Paciente: Estou chiando.'});
    radar.recalculate({remote:true});
    assert.equal(calls[0].signal.aborted,false);
    set({fields:{hda:'Paciente: Tenho falta de ar.'},transcript:'Paciente: Estou chiando.\nPaciente: Dor no peito.'});
    radar.recalculate({remote:true});
    assert.equal(radar.state.facts.chest.state,'known_present','new alarm evidence must be visible locally');
    calls[0].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    timer.tick(1500);assert.equal(calls.length,2,'appended evidence needs one follow-up request');
    calls[1].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    timer.tick(2000);assert.equal(calls.length,2);
    radar.reset();
  }finally{timer.restore()}
});

test('changed clinical fields cancel obsolete work; concurrent calls and failures do not loop',async()=>{
  const timer=clock();try{
    const {radar,calls,set}=setup();
    const first=radar.analyzeRemote(),same=radar.analyzeRemote();
    assert.equal(calls.length,1);await same;
    set({fields:{hda:'Paciente: Dor torácica e síncope.'},transcript:''});
    radar.recalculate({remote:true});
    assert.equal(calls[0].signal.aborted,true);
    calls[0].resolve({items:[]});await first;
    timer.tick(1500);assert.equal(calls.length,2);
    calls[1].reject(new Error('synthetic network failure'));
    await Promise.resolve();await Promise.resolve();timer.tick(2000);
    assert.equal(calls.length,2,'failure cannot trigger repeated paid calls');
    const retry=radar.analyzeRemote();assert.equal(calls.length,3);
    calls[2].resolve({items:[]});await retry;radar.reset();
  }finally{timer.restore()}
});

test('owner and encounter changes reject late results without carrying answers',async()=>{
  const timer=clock();try{
    const {radar,calls}=setup();
    const old=radar.analyzeRemote();radar.setOwner('other-synthetic-doctor');
    assert.equal(calls[0].signal.aborted,true);
    calls[0].resolve({items:[{id:'foreign',concept:'dyspnea',question:'foreign'}]});await old;
    assert.equal(radar.snapshot().owner,'other-synthetic-doctor');
    assert.equal(radar.state.items.some(item=>item.id==='foreign'),false);
    const encounter=radar.snapshot().encounter;radar.reset();
    assert.notEqual(radar.snapshot().encounter,encounter);
  }finally{timer.restore()}
});


test('trailing spaces and tabs in transcript or clinical fields never schedule a second paid analysis',async()=>{
  const timer=clock();try{
    const {radar,calls,set}=setup();
    const fields={hda:'Paciente: Tenho falta de ar.  '};
    set({fields,transcript:'Paciente: Nego febre.   \t'});
    radar.recalculate({remote:true});timer.tick(1500);
    assert.equal(calls.length,1);
    assert.equal(calls[0].input.transcript,'Paciente: Nego febre.   \t',
      'request payload retains literal transcript despite the scheduling key');
    assert.equal(calls[0].input.fields.hda,'Paciente: Tenho falta de ar.  ',
      'clinical fields must remain literal in provider payload');
    set({fields:{hda:'Paciente: Tenho falta de ar.'},transcript:'Paciente: Nego febre.'});
    radar.recalculate({remote:true});
    assert.equal(calls[0].signal.aborted,false,'whitespace-only ASR updates cannot abort a useful request');
    calls[0].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    timer.tick(2000);assert.equal(calls.length,1,
      'trailing formatting alone cannot bill the provider again');
    radar.reset();
  }finally{timer.restore()}
});

test('negation, units, speaker boundaries and clinical fields still trigger remote analysis',async()=>{
  const timer=clock();try{
    const {radar,calls,set}=setup();
    const base={hda:'Paciente: Tenho falta de ar.'};
    set({fields:base,transcript:'Paciente: Não tenho alergias.'});
    radar.recalculate({remote:true});timer.tick(1500);
    assert.equal(calls.length,1);
    calls[0].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    set({fields:base,transcript:'Paciente: Tenho alergias.'});
    radar.recalculate({remote:true});timer.tick(1500);
    assert.equal(calls.length,2,'negation changed');
    calls[1].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    set({fields:base,transcript:'Paciente: Tenho alergias.\nMédico: Qual medicamento?'});
    radar.recalculate({remote:true});timer.tick(1500);
    assert.equal(calls.length,3,'new line and speaker require a fresh interpretation');
    calls[2].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    set({fields:base,transcript:'Paciente: Tomei 10 mg.'});
    radar.recalculate({remote:true});timer.tick(1500);
    assert.equal(calls.length,4,'dosage change is not normalized');
    calls[3].resolve({items:[]});await Promise.resolve();await Promise.resolve();
    set({fields:{hda:'Paciente: Tenho falta de ar e síncope.'},transcript:'Paciente: Tomei 10 mg.'});
    radar.recalculate({remote:true});timer.tick(1500);
    assert.equal(calls.length,5,'clinical field changes must never be suppressed');
    radar.reset();
  }finally{timer.restore()}
});


test('field insertion-order changes do not trigger a duplicate Radar provider call',async()=>{
 const timer=clock();try{
  const {radar,calls,set}=setup();
  const first={hda:'Paciente: Nego febre.',antecedentes:'Paciente: Sem comorbidades.'};
  set({fields:first,transcript:'Paciente: Dor no joelho.'});
  radar.recalculate({remote:true});timer.tick(1500);
  assert.equal(calls.length,1);
  assert.deepEqual(Object.keys(calls[0].input.fields),['hda','antecedentes'],
   'the provider receives the original field order; no clinical payload is rewritten');
  set({fields:{antecedentes:first.antecedentes,hda:first.hda},
    transcript:'Paciente: Dor no joelho.'});
  radar.recalculate({remote:true});
  assert.equal(calls[0].signal.aborted,false);
  calls[0].resolve({items:[]});
  await Promise.resolve();await Promise.resolve();
  timer.tick(2000);
  assert.equal(calls.length,1,'reordered identical clinical fields are the same evidence');
  radar.reset();
 }finally{timer.restore()}
});

test('append-only speech retains in-flight analysis even if object field order changes',async()=>{
 const timer=clock();try{
  const {radar,calls,set}=setup();
  const first={hda:'Paciente: Dor no joelho.',antecedentes:'Sem alergias.'};
  set({fields:first,transcript:'Paciente: Dor no joelho.'});
  radar.recalculate({remote:true});timer.tick(1500);
  assert.equal(calls.length,1);
  set({fields:{antecedentes:first.antecedentes,hda:first.hda},
    transcript:'Paciente: Dor no joelho.\nPaciente: Apresenta edema recente.'});
  radar.recalculate({remote:true});
  assert.equal(calls[0].signal.aborted,false,
   'an unchanged clinical field object must not abort valid ongoing analysis');
  calls[0].resolve({items:[]});
  await Promise.resolve();await Promise.resolve();
  timer.tick(1500);
  assert.equal(calls.length,2,
   'new clinical speech still schedules exactly one follow-up analysis');
  calls[1].resolve({items:[]});
  await Promise.resolve();await Promise.resolve();timer.tick(2000);
  assert.equal(calls.length,2);
  radar.reset();
 }finally{timer.restore()}
});

test('reordering cannot hide changed negations, dosages or clinical field values',async()=>{
 const timer=clock();try{
  const {radar,calls,set}=setup();
  const first={hda:'Paciente: Nega falta de ar.',medicacoes:'Dipirona 500 mg.'};
  set({fields:first,transcript:'Paciente: Relata dor torácica.'});
  radar.recalculate({remote:true});timer.tick(1500);
  assert.equal(calls.length,1);
  set({fields:{medicacoes:'Dipirona 1000 mg.',hda:'Paciente: Refere falta de ar.'},
    transcript:'Paciente: Relata dor torácica.'});
  radar.recalculate({remote:true});
  assert.equal(calls[0].signal.aborted,true,'changed medication and negation cancel stale work');
  calls[0].resolve({items:[]});
  await Promise.resolve();await Promise.resolve();
  timer.tick(1500);
  assert.equal(calls.length,2,'clinically different text must trigger a new request');
  assert.equal(calls[1].input.fields.medicacoes,'Dipirona 1000 mg.');
  assert.equal(calls[1].input.fields.hda,'Paciente: Refere falta de ar.');
  radar.reset();
 }finally{timer.restore()}
});


test('status-only Radar review does not cancel or duplicate a paid analysis',async()=>{
 const timer=clock();
 try{
  let context={fields:{hda:'Paciente: Dor torácica.'},transcript:''};
  const calls=[],persisted=[];
  const radar=NexaRadarController.create({
   context:()=>context,publish(){},
   apply:fields=>{context={...context,fields}},
   persist:()=>persisted.push('ledger'),
   analyze:(input,signal)=>new Promise((resolve,reject)=>calls.push({input,signal,resolve,reject}))
  });
  radar.setOwner('synthetic-doctor');
  radar.recalculate({remote:true});timer.tick(1500);
  assert.equal(calls.length,1,'initial evidence requires a provider analysis');
  const first=radar.state.items.find(i=>i.concept==='dyspnea');
  assert.ok(first,'chest pain must trigger dyspnea question');
  const beforeFields=structuredClone(context.fields);
  assert.equal(radar.respond(first.id,'Já avaliado','evaluated'),true);
  assert.equal(calls[0].signal.aborted,false,
   'status-only review must not cancel clinically relevant inflight analysis');
  assert.deepEqual(context.fields,beforeFields,
   'status-only review never fabricates clinical evidence');
  assert.equal(radar.snapshot().ledger[first.id].action,'evaluated');
  assert.equal(persisted.length,1,'review still persists audit ledger');
  calls[0].resolve({items:[]});
  for(let k=0;k<6;k++)await Promise.resolve();
  timer.tick(2500);
  assert.equal(calls.length,1,
   'status-only review must not cause an extra provider request');
  const second=radar.state.items.find(i=>
   !['comorbidities','allergies','medicines'].includes(i.concept));
  assert.ok(second,'another optional clinical gap exists');
  assert.equal(radar.respond(second.id,'Dispensar','dismissed'),true);
  timer.tick(2500);
  assert.equal(calls.length,1,'dismissal of unchanged evidence stays local');
  assert.equal(persisted.length,2,'both review actions remain auditable');
  radar.reset();
 }finally{timer.restore()}
});

test('new clinical answer after status-only review still triggers provider analysis',async()=>{
 const timer=clock();
 try{
  let context={fields:{hda:'Paciente: Dor torácica.'},transcript:''};
  const calls=[];
  const radar=NexaRadarController.create({
   context:()=>context,publish(){},
   apply:fields=>{context={...context,fields}},
   analyze:(input,signal)=>new Promise((resolve,reject)=>calls.push({input,signal,resolve,reject}))
  });
  radar.setOwner('synthetic-doctor');
  radar.recalculate({remote:true});timer.tick(1500);
  assert.equal(calls.length,1);
  const item=radar.state.items.find(i=>i.concept==='dyspnea');
  assert.ok(item);
  radar.respond(item.id,'Não','answer');
  assert.equal(calls[0].signal.aborted,true,
   'new documented negation invalidates stale interpretation');
  assert.doesNotMatch(context.fields.hda,/negado/i,'Radar 3.2: the answer is never written into the record');
  calls[0].resolve({items:[]});
  for(let k=0;k<6;k++)await Promise.resolve();
  timer.tick(1500);
  assert.equal(calls.length,2,'new patient evidence must be analyzed again');
  assert.doesNotMatch(calls[1].input.fields.hda,/negado/i);
  calls[1].resolve({items:[]});
  for(let k=0;k<6;k++)await Promise.resolve();
  radar.reset();
 }finally{timer.restore()}
});
