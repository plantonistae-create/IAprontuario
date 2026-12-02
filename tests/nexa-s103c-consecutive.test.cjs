'use strict';
// S10.3c — consecutive consultations and physician switches on the REAL controller + engine (synthetic): nothing answered, asked, in flight or pending in consultation A may appear in B.
const {test}=require('node:test');const assert=require('node:assert/strict');
global.window=global;global.NexaRadarEngine=require('../nexa-radar-engine');require('../nexa-radar-controller');
function make(transcriptA){let context={fields:{queixa_principal:'Tosse',hda:'Tosse há três dias.'},transcript:transcriptA||''};const calls=[],published=[];
  const adapter={context:()=>context,publish:s=>published.push(s),apply:f=>context={...context,fields:f},analyze:(c,signal)=>new Promise((resolve,reject)=>{calls.push({c,signal,resolve,reject});signal?.addEventListener?.('abort',()=>reject(Object.assign(new Error('aborted'),{name:'AbortError'})))})};
  const api=NexaRadarController.create(adapter);api.setOwner('dr-1');api.recalculate();return{api,calls,set:c=>context=c,published};}
const ids=a=>a.state.items.map(i=>i.id);
test('answers of consultation A never survive into B (same physician)',()=>{
  const {api,set}=make('Médico: Alergias?\nPaciente: Alergia a dipirona.');api.recalculate();
  const a=api.snapshot();api.respond('comorbidities','Hipertensão');assert.ok(api.snapshot().ledger.comorbidities);
  set({fields:{queixa_principal:'Dor lombar',hda:'Dor lombar há duas semanas.'},transcript:''});api.reset('dr-1');
  assert.deepEqual(api.snapshot().ledger,{});assert.ok(ids(api).includes('allergies'),'allergies is asked again in B (A\'s fact is not B\'s)');
  assert.notEqual(api.state.facts?.allergies?.state,'known_present');
});
test('an AI request in flight for A cannot publish into B (epoch invalidation) and a stale result is dropped',async()=>{
  const {api,calls,set}=make();const p=api.analyzeRemote();assert.equal(calls.length,1);const settled=p.catch(()=>{});
  set({fields:{queixa_principal:'Dor de cabeça',hda:'Cefaleia.'},transcript:''});api.reset('dr-1');
  calls[0].resolve({items:[{id:'ai-from-A',concept:'x',question:'Pergunta da consulta A?',priority:'high'}],alerts:[]});await Promise.race([settled,new Promise(r=>setTimeout(r,300))]);
  assert.ok(!JSON.stringify(api.state).includes('Pergunta da consulta A'),'stale AI item from A must not appear in B');
});
test('physician switch: ledger and state cleared, in-flight request aborted',async()=>{
  const {api,calls}=make();api.respond('allergies','Nenhuma');const p=api.analyzeRemote();api.setOwner('dr-2');
  assert.deepEqual(api.snapshot().ledger,{});assert.equal(calls[0].signal.aborted,true);await Promise.race([p.catch(()=>{}),new Promise(r=>setTimeout(r,300))]);
  api.restore({version:1,owner:'dr-1',encounter:'e',ledger:{allergies:{action:'answer',value:'Nenhuma'}}},'dr-2');
  assert.deepEqual(api.snapshot().ledger,{},'a snapshot of another physician must not restore any answer');
});
test('ten consecutive consultations: ledger/encounter id never repeat and nothing carries over',()=>{
  const {api,set}=make();const seen=new Set();
  for(let i=0;i<10;i++){set({fields:{queixa_principal:'Q'+i,hda:'H'+i},transcript:`Médico: Alergias?\nPaciente: ${i%2?'Nenhuma alergia.':'Alergia a penicilina.'}`});api.reset('dr-1');api.respond('comorbidities','C'+i);
    const e=api.state.encounter;assert.ok(!seen.has(e),'fresh encounter id each time');seen.add(e);assert.deepEqual(Object.keys(api.snapshot().ledger),['comorbidities']);assert.ok(JSON.stringify(api.snapshot().ledger).includes('C'+i)&&!JSON.stringify(api.snapshot().ledger).includes('C'+(i-1)));}
  assert.equal(seen.size,10);
});
