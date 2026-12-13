'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
global.NexaRadarEngine=require('../nexa-radar-engine');const C=global.NexaRadarCadence=require('../nexa-radar-cadence-s103.js');require('../nexa-radar-controller');
const {run,MODES}=require('../scripts/s103-cadence-benchmark.cjs');const {SCEN}=require('./fixtures/s103-synthetic-consults.cjs');
test('config clamps: floor 1500 ms, normal gap >= floor, priority gap <= normal gap, max wait >= normal gap; garbage -> defaults',()=>{
  const c=C.config({minGapMs:10,groupMs:'x',normalGapMs:100,priorityGapMs:999999,maxWaitMs:1});
  assert.ok(c.minGapMs>=1500&&c.normalGapMs>=c.minGapMs&&c.priorityGapMs<=c.normalGapMs&&c.maxWaitMs>=c.normalGapMs&&c.groupMs===C.DEFAULTS.groupMs);
  assert.deepEqual(C.config(null),{...C.DEFAULTS});
});
test('nextDelay properties: bounded postponement, floor respected, force immediate, priority never slower than normal (randomised)',()=>{
  let seed=7;const r=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  for(let i=0;i<5000;i++){
    const now=1e6+Math.floor(r()*1e5),first=now-Math.floor(r()*20000),last=now-Math.floor(r()*30000);const cfg=C.config({});
    const n=C.nextDelay({now,lastRequestAt:last,firstDirtyAt:first,relevant:false},cfg),p=C.nextDelay({now,lastRequestAt:last,firstDirtyAt:first,relevant:true},cfg);
    assert.ok(n>=0&&p>=0&&p<=n,'priority is never slower');
    assert.ok(now+n>=last+cfg.minGapMs&&now+p>=last+cfg.minGapMs,'floor');
    assert.ok(n===0||now+n<=Math.max(first+cfg.maxWaitMs,last+cfg.minGapMs),'bounded: no indefinite postponement');
    assert.equal(C.nextDelay({now,lastRequestAt:last,firstDirtyAt:first,force:true},cfg),0);
  }
});
test('relevance only moves WHEN a request is sent: red-flag/medication/allergy terms and watched fields are relevant, chit-chat is not',()=>{
  assert.equal(C.isRelevantChange({transcript:'a'},{transcript:'a\nPaciente: tenho falta de ar'}),true);
  assert.equal(C.isRelevantChange({transcript:'a'},{transcript:'a\nPaciente: uso 40 mg de prednisona'}),true);
  assert.equal(C.isRelevantChange({transcript:'a'},{transcript:'a\nMédico: Certo, entendi.'}),false);
  assert.equal(C.isRelevantChange({transcript:'a',fields:{alergias:''}},{transcript:'a',fields:{alergias:'Dipirona'}}),true);
});
test('benchmark on the REAL controller: adaptive candidate cuts calls vs legacy 1.5 s in every synthetic scenario, covers every relevant utterance, bounded latency',async()=>{
  for(const [name,sc] of Object.entries(SCEN)){
    const leg=await run(sc,MODES.legacy_1500),ad=await run(sc,MODES.adaptive_default);
    assert.ok(ad.calls<leg.calls,`${name}: ${ad.calls} < ${leg.calls}`);assert.ok(ad.calls<=leg.calls*0.75,`${name}: at least 25% fewer calls`);
    assert.equal(ad.never_covered,0,name+': no relevant utterance left unprocessed');
    assert.ok(ad.lat_max_s<=12,name+': bounded wait '+ad.lat_max_s);assert.ok(ad.usd<leg.usd);
    assert.equal(leg.never_covered,0);
  }
});
function clock(){const o={now:Date.now,st:global.setTimeout,ct:global.clearTimeout};let now=1e6,id=0;const q=new Map();Date.now=()=>now;global.setTimeout=(fn,d=0)=>{const i=++id;q.set(i,{at:now+Number(d),fn});return i};global.clearTimeout=i=>q.delete(i);
  return{async tick(ms){const end=now+ms;for(;;){const due=[...q].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!due)break;now=due[1].at;q.delete(due[0]);due[1].fn();await Promise.resolve();await Promise.resolve()}now=end;await Promise.resolve();await Promise.resolve()},restore(){Date.now=o.now;global.setTimeout=o.st;global.clearTimeout=o.ct}}}
function setup(cadence){let ctx={fields:{hda:'Paciente: Tenho falta de ar.'},transcript:'Paciente: tenho tosse.'};const calls=[];const adapter={context:()=>ctx,publish(){},apply(){},cadence:()=>cadence,analyze:(i,s)=>new Promise((res,rej)=>calls.push({res,rej,s}))};const api=NexaRadarController.create(adapter);api.setOwner('b');return{api,calls,set:t=>{ctx={...ctx,transcript:t}}}}
const CFG={groupMs:4000,normalGapMs:10000,priorityGapMs:3500,maxWaitMs:12000};
test('failure: no automatic retry for the same evidence; state says unavailable (never "current"); new evidence triggers a new attempt',async()=>{
  const k=clock();try{const {api,calls,set}=setup(CFG);api.recalculate({remote:true});await k.tick(4100);assert.equal(calls.length,1);
    calls[0].rej(new Error('down'));await k.tick(60000);assert.equal(calls.length,1,'no retry storm');assert.equal(api.state.remote.status,'unavailable');assert.equal(api.state.remote.local_checks,'active');
    set('Paciente: tenho tosse.\nPaciente: e falta de ar');api.recalculate({remote:true});await k.tick(12500);assert.equal(calls.length,2,'new evidence => one new attempt');api.reset()}finally{k.restore()}
});
test('stale: after new context an old remote answer is reported as stale, never as current',async()=>{
  const k=clock();try{const {api,calls,set}=setup(CFG);api.recalculate({remote:true});await k.tick(4100);calls[0].res({items:[],observations:[],provider:'openai',model:'m1'});await k.tick(100);assert.equal(api.state.remote.status,'current');
    set('Paciente: tenho tosse.\nPaciente: dor no peito');api.recalculate({remote:true});assert.equal(api.state.remote.status,'stale');api.reset()}finally{k.restore()}
});
test('final re-evaluation: unprocessed context is sent immediately when the recording stops (adaptive only)',async()=>{
  const k=clock();try{const {api,calls,set}=setup(CFG);api.recalculate({remote:true});await k.tick(4100);calls[0].res({items:[]});await k.tick(100);
    set('Paciente: tenho tosse.\nMédico: vou prescrever amoxicilina 500 mg');api.recalculate({remote:true});const before=calls.length;api.setTranscriptStatus('stopped');await k.tick(50);assert.equal(calls.length,before+1);api.reset()}finally{k.restore()}
});
test('default (no cadence) keeps the legacy fixed spacing: first analysis after 300 ms',async()=>{
  const k=clock();try{const {api,calls}=setup(null);api.recalculate({remote:true});await k.tick(350);assert.equal(calls.length,1);api.reset()}finally{k.restore()}
});
