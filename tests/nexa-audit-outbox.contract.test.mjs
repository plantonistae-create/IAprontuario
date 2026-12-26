import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const code=fs.readFileSync(new URL('../nexa-audit-outbox-v18.9.19.js',import.meta.url),'utf8');
const loader=fs.readFileSync(new URL('../nexa-hotfix.js',import.meta.url),'utf8');
for(const token of ['indexedDB.open','auditSubmitUrl','AUDIT_SUBMIT_PATH','sessionAuth','reconcileRemoteReady','remote_reconcile','reset_safety_net','manual_priority','idempotency_key','owner_user_id','snapshot_version','audit_submission_snapshot','learning_layers','audit_corrected','AbortController','ALREADY_SUBMITTED','ALREADY_REVIEWED','RECOVERED_STALE_SENDING','nexa:audit-outbox-queued','nexa:audit-outbox-refreshed','stable_encounter','visibility_hidden'])assert.ok(code.includes(token),`missing ${token}`);
assert.ok(code.includes('nexaEncounterAutosave18101'),'audit outbox must share encounter identity with autosave');
assert.ok(!code.includes('https://fmkrcieubrlltiggyauc.supabase.co/functions/v1/submit-audit-case'),'audit outbox must not hardcode production endpoint');
for(const sel of ['#resetBtn','#nexaRadarResetBtn','#nfClear','#nfTopClear','#nexaNewCaseBtn','#nexaTopReset','#submitAuditBtn'])assert.ok(code.includes(sel),`missing ${sel}`);
assert.ok(loader.includes('nexa-audit-outbox-v18.9.19.js'),'outbox not loaded');
assert.ok(loader.indexOf('nexa-audit-outbox-v18.9.19.js')<loader.indexOf('nexa-history-style-audit-v18.9.7.js'),'outbox must bind before legacy finalize handler');
new Function(code);

const local=new Map(),session=new Map(),memory=new Map(),timers=new Map();
let timerId=0;
const fieldValues={queixa_principal:'Dor torácica',hda:'Paciente com dor torácica iniciada há duas horas, sem síncope.',exame_fisico:'BEG, eupneico.',hipotese_diagnostica:'Dor torácica a esclarecer',conduta:'ECG e reavaliação.',comorbidades:'HAS',antecedentes:'',medicacoes:'',alergias:'',orientacoes_alta:'',sugestoes_perguntas:''};
const storage=map=>({get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)});
local.set('sb-auth-token',JSON.stringify({access_token:'token-A',user:{id:'doctor-A'}}));
let fetchMode='success',fetchCount=0,fetchUrls=[],uuidN=0,sessionUserId='doctor-A',sessionToken='real-session-token';
const document={
  hidden:false,documentElement:{dataset:{}},body:{appendChild(){}},
  querySelector(sel){const m=sel.match(/data-key="([^"]+)"/);return m?{value:fieldValues[m[1]]||''}:null},
  getElementById(id){if(id==='conductRecordText')return{value:fieldValues.conduta};if(id==='aiHypothesisOriginal')return{textContent:'Síndrome coronariana aguda'};if(id==='physicianHypothesis')return{value:'Dor torácica a esclarecer'};if(id==='physicianCid')return{value:'R07.4'};return null},
  createElement(){return{style:{},remove(){}}},addEventListener(){}
};
const remoteReady=[{encounter_id:'11111111-1111-4111-8111-111111111111',audit_priority:0,updated_at:'2026-09-27T10:00:00Z',sync_version:3}];
const query={select(){return this},eq(){return this},order(){return this},limit:async()=>({data:remoteReady,error:null})};
const context={console,document,localStorage:storage(local),sessionStorage:storage(session),structuredClone,AbortController,CustomEvent:class{constructor(type,init){this.type=type;this.detail=init?.detail}},crypto:{randomUUID:()=>`uuid-${++uuidN}`},setTimeout:(fn,delay)=>{timers.set(++timerId,delay);return timerId},clearTimeout:id=>timers.delete(id),addEventListener(){},window:null,indexedDB:{open(){throw new Error('test must use adapter')}},nexaClinicalSupabase18101:{supabaseUrl:'https://synthetic.supabase.co',supabaseKey:'synthetic-publishable-key',auth:{getSession:async()=>({data:{session:{access_token:sessionToken,user:{id:sessionUserId}}},error:null})},from:()=>query},fetch:async url=>{fetchCount++;fetchUrls.push(String(url));if(fetchMode==='success')return{ok:true,json:async()=>({id:'case-1'})};if(fetchMode==='updated')return{ok:true,json:async()=>({ok:true,updated:true})};if(fetchMode==='already')return{ok:false,status:409,json:async()=>({error:'ALREADY_SUBMITTED'})};if(fetchMode==='423')return{ok:false,status:423,json:async()=>({error:'AUDIT_GATE_C_NO_GO',audit_submitted:false})};if(fetchMode==='reviewed')return{ok:false,status:409,json:async()=>({error:'ALREADY_REVIEWED'})};return{ok:false,status:500,json:async()=>({error:'SERVER_FAIL'})}}};
context.window=context;context.currentProf={id:'doctor-A'};context.nexaClinicalRuntime18121={getProfile:()=>context.currentProf};context.nexaDestinationFlow18915={state:{recommended:'alta',final:'internacao',status:'altered',source:'physician'}};context.dispatchEvent=()=>true;
vm.runInNewContext(code,context);
const api=context.nexaAuditOutbox18919;
// Simulate "Permanecer conectado" unchecked: no localStorage token.
local.clear();
assert.equal(api.owner(),'doctor-A','in-memory login must still own audit submission');
const sessionAuth=await api.sessionAuth();assert.equal(sessionAuth.access,'real-session-token','outbox must use Supabase client session token');assert.equal(sessionAuth.userId,'doctor-A');
const adapter={get:async k=>memory.get(k)||null,put:async x=>{memory.set(x.idempotency_key,structuredClone(x));return structuredClone(x)},all:async()=>[...memory.values()].map(item=>structuredClone(item))};
api.setStoreAdapter(adapter);

assert.equal(api.valid({}),false,'empty case must not be valid');
const savedFields=structuredClone(fieldValues);for(const k of Object.keys(fieldValues))fieldValues[k]='';
assert.equal(await api.buildSnapshot('stable_encounter'),null,'empty encounter must not enter audit outbox');
Object.assign(fieldValues,savedFields);
const s1=await api.buildSnapshot('manual_priority');
const s2=await api.buildSnapshot('reset_safety_net');
assert.equal(s1.source_consultation_id,s2.source_consultation_id,'same encounter must keep source id');
assert.equal(s1.idempotency_key,s2.idempotency_key,'manual + reset must share idempotency key');
assert.equal(s1.payload.fields.conduta,fieldValues.conduta);
assert.equal(s1.payload.core_context.destination.recommended,'alta');
assert.equal(s1.payload.core_context.destination.final,'internacao');
await api.enqueue(s1);await api.enqueue(s2);assert.equal(memory.size,1,'duplicate trigger must keep one outbox item');
for(let i=0;i<5;i++){fieldValues.hda=`Paciente com dor torácica revisada no autosave ${i} e evolução clínica estável.`;await api.enqueue(await api.buildSnapshot('stable_encounter'))}
assert.equal(memory.size,1,'five autosaves must keep exactly one audit identity');
assert.match(memory.get(s1.idempotency_key).payload.fields.hda,/autosave 4/,'latest pending snapshot must replace older pending payload');
fieldValues.hda='Texto alterado depois do snapshot.';assert.notEqual(memory.get(s1.idempotency_key).payload.fields.hda,fieldValues.hda,'stored snapshot must be immutable from later UI edits');

fetchMode='success';let result=await api.sendItem(memory.get(s1.idempotency_key));assert.equal(result.sent,true);assert.equal(memory.get(s1.idempotency_key).state,'sent');assert.equal(fetchUrls.at(-1),'https://synthetic.supabase.co/functions/v1/submit-audit-case','audit outbox must submit to the active Supabase project, never the GitHub Pages origin');
fieldValues.hda='Paciente com dor torácica revisada e evolução atualizada.';
const refreshed=await api.buildSnapshot('stable_encounter');await api.enqueue(refreshed);assert.equal(memory.get(s1.idempotency_key).state,'queued','later encounter changes must requeue the same audit identity');assert.equal(memory.size,1);
fetchMode='updated';result=await api.sendItem(memory.get(s1.idempotency_key));assert.equal(result.sent,true);assert.equal(memory.get(s1.idempotency_key).server_result,'updated');
await api.enqueue(await api.buildSnapshot('stable_encounter'));fetchMode='reviewed';result=await api.sendItem(memory.get(s1.idempotency_key));assert.equal(result.locked,true);assert.equal(memory.get(s1.idempotency_key).state,'locked');
const lockedPayload=memory.get(s1.idempotency_key).payload.fields.hda;fieldValues.hda='Mudança posterior que não pode reabrir auditoria concluída.';await api.enqueue(await api.buildSnapshot('stable_encounter'));assert.equal(memory.get(s1.idempotency_key).state,'locked');assert.equal(memory.get(s1.idempotency_key).payload.fields.hda,lockedPayload);
api.rotateEncounter('doctor-A');
const authItem=await api.buildSnapshot('auth_test');await api.enqueue(authItem);
const sentCount=fetchCount;
local.set('sb-auth-token',JSON.stringify({access_token:'token-B',user:{id:'doctor-B'}}));result=await api.sendItem(authItem);assert.equal(result.sent,true,'real Supabase session must override stale localStorage auth');assert.equal(fetchCount,sentCount+1);
sessionUserId='doctor-B';result=await api.sendItem(authItem);assert.equal(result.skipped,true,'real session for another user must not submit doctor A outbox');assert.equal(fetchCount,sentCount+1);
sessionUserId='doctor-A';local.set('sb-auth-token',JSON.stringify({access_token:'token-A',user:{id:'doctor-A'}}));

const remoteResult=await api.reconcileRemoteReady(5);assert.equal(remoteResult.processed,1,'remote reconciliation must inspect ready encounters');assert.equal(remoteResult.sent,1,'remote reconciliation must submit ready encounter idempotently');
const sentAfterFirstReconcile=fetchCount;
const reconcileAgain=await api.reconcileRemoteReady(5);
assert.equal(reconcileAgain.sent,0,'already acknowledged remote version must not be resent in loops');
assert.equal(reconcileAgain.skipped,1);
assert.equal(fetchCount,sentAfterFirstReconcile,'focus/visibility must not flood audit endpoint with duplicate 409 requests');

const oldId=s1.source_consultation_id;api.rotateEncounter('doctor-A');const s3=await api.buildSnapshot('new_case');assert.notEqual(s3.source_consultation_id,oldId,'new encounter must rotate identity');
await api.enqueue(s3);fetchMode='already';result=await api.sendItem(memory.get(s3.idempotency_key));assert.equal(result.sent,true);assert.equal(memory.get(s3.idempotency_key).server_result,'ALREADY_SUBMITTED');
api.rotateEncounter('doctor-A');const s4=await api.buildSnapshot('retry_case');await api.enqueue(s4);fetchMode='500';result=await api.sendItem(memory.get(s4.idempotency_key));assert.equal(result.sent,false);assert.equal(memory.get(s4.idempotency_key).state,'queued');assert.equal(memory.get(s4.idempotency_key).last_error,'SERVER_FAIL');assert.ok(memory.get(s4.idempotency_key).next_attempt_at,'failed item needs retry schedule');
assert.ok(api.backoff(2)>=5000,'backoff must be positive and increasing');


const syntheticAutosave={sync_state:'pending',encounter_state:'ready_for_audit',owner_user_id:'doctor-A'};
context.nexaEncounterAutosave18101={get:async()=>structuredClone(syntheticAutosave)};
const beforePending=fetchCount;
const pendingSource=await api.sendItem({...s4,state:'queued'});
assert.equal(pendingSource.pending,true,'audit must wait for server confirmation of clinical source');
const deferredSource=await api.get(s4.idempotency_key);
assert.equal(deferredSource.last_error,'SOURCE_NOT_SYNCED','pending source must leave durable retry reason');
assert.ok(deferredSource.next_attempt_at,'pending source must have a persisted audit retry deadline');
assert.equal(deferredSource.state,'queued','pending source must stay recoverable in audit queue');
assert.equal(fetchCount,beforePending,'an unconfirmed source must not hit audit endpoint');
syntheticAutosave.sync_state='synced';
syntheticAutosave.encounter_state='ready_for_audit';
fetchMode='success';
const confirmedSource=await api.sendItem({...s4,state:'queued'});
assert.equal(confirmedSource.sent,true,'after server ACK queued audit should be deliverable');
assert.equal(fetchCount,beforePending+1);

// Gate C: retain the queued snapshot, suppress all automatic triggers in this
// page, and allow another explicit attempt. Existing queue rows need no migration.
api.rotateEncounter('doctor-A');
const gated=await api.buildSnapshot('gate_c');
await api.enqueue(gated);
fetchMode='423';
const beforeGate=fetchCount;
const gateResult=await api.flush('startup');
assert.equal(gateResult.sent,0);
assert.equal(gateResult.pending,1);
const blocked=await api.get(gated.idempotency_key);
assert.equal(blocked.state,'queued');
assert.equal(blocked.last_error,'AUDIT_GATE_C_NO_GO');
assert.equal(blocked.next_attempt_at,null);
assert.equal(blocked.sent_at,undefined);
assert.deepEqual(blocked.payload,structuredClone(gated.payload));
assert.equal(fetchCount,beforeGate+1);
assert.deepEqual([...timers.values()],[1800],'423 must not schedule a retry timer');
for(const reason of ['scheduled_retry','focus','online','visible','reset','event']){
 await api.flush(reason);
}
assert.deepEqual(await api.get(gated.idempotency_key),blocked);
await api.enqueue(await api.buildSnapshot('stable_encounter'));
await api.flush('stable_encounter');
remoteReady.push({encounter_id:gated.source_consultation_id,sync_version:1});
await api.reconcileRemoteReady();
assert.equal(fetchCount,beforeGate+1,'automatic refresh and remote reconciliation must respect the 423');
assert.equal((await api.get(gated.idempotency_key)).last_error,'AUDIT_GATE_C_NO_GO');
await api.flush('manual_priority');
assert.equal(fetchCount,beforeGate+2,'manual priority must retry');
assert.equal((await api.get(gated.idempotency_key)).state,'queued');
assert.equal((await api.get(gated.idempotency_key)).next_attempt_at,null);
assert.deepEqual([...timers.values()],[1800]);
fetchMode='500';
await api.flush('manual');
const retry=await api.get(gated.idempotency_key);
assert.equal(retry.state,'queued');
assert.equal(retry.last_error,'SERVER_FAIL');
assert.ok(retry.next_attempt_at);
assert.ok([...timers.values()].some(delay=>delay>=5000),'500 must schedule backoff');

// Remote-only automatic reconciliation also pauses after 423, including
// changes to the remote version. The existing recovery button can retry.
const remoteOnly={encounter_id:'remote-gate',sync_version:1};
remoteReady.push(remoteOnly);
fetchMode='423';
const beforeRemoteGate=fetchCount;
assert.equal((await api.reconcileRemoteReady()).failed,2);
remoteOnly.sync_version++;
await api.reconcileRemoteReady();
assert.equal(fetchCount,beforeRemoteGate+2);
const remoteManual=await api.submitRemoteEncounter(remoteOnly,sessionAuth);
assert.equal(remoteManual.sent,false);
assert.equal(remoteManual.error,'AUDIT_GATE_C_NO_GO');
assert.equal(fetchCount,beforeRemoteGate+3);
assert.equal((await api.get(gated.idempotency_key)).next_attempt_at,null);
assert.equal((await api.get(gated.idempotency_key)).last_error,'AUDIT_GATE_C_NO_GO');
// Reload with the same durable queue, racing the two startup delivery paths.
remoteReady.splice(0,remoteReady.length,{encounter_id:gated.source_consultation_id,sync_version:1});
context.__NEXA_AUDIT_OUTBOX_V18_9_19__=false;
vm.runInNewContext(code,context);
const reloaded=context.nexaAuditOutbox18919;
reloaded.setStoreAdapter(adapter);
const beforeReload=fetchCount;
await Promise.all([reloaded.flush('startup'),reloaded.reconcileRemoteReady()]);
assert.equal(fetchCount,beforeReload+1,'new page permits only one automatic 423 per source');
await reloaded.flush('focus');
await reloaded.reconcileRemoteReady();
assert.equal(fetchCount,beforeReload+1);
assert.equal((await reloaded.get(gated.idempotency_key)).state,'queued');
assert.equal((await reloaded.get(gated.idempotency_key)).next_attempt_at,null);
// An in-flight response must never acknowledge or replace a newer queued snapshot.
const originalFetch=context.fetch;
for(const mode of ['success','423','500','reviewed']){
 reloaded.rotateEncounter('doctor-A');
 const older=await reloaded.buildSnapshot('race');await reloaded.enqueue(older);
 let release,started;
 const sending=new Promise(resolve=>{started=resolve});
 const response=new Promise(resolve=>{release=resolve});
 fetchMode=mode;
 context.fetch=async(...args)=>{started();await response;return originalFetch(...args)};
 const pending=reloaded.sendItem(older);
 await sending;
 fieldValues.hda=`Edição mais recente durante o envio ${mode}.`;
 const newer=await reloaded.buildSnapshot('race');
 // Equal timestamps must still detect a different payload.
 newer.captured_at=older.captured_at;
 const queued=await reloaded.enqueue(newer);
 release();
 assert.equal((await pending).stale,true,mode);
 assert.deepEqual(await reloaded.get(older.idempotency_key),queued,mode);
 assert.equal(queued.state,'queued',mode);
 context.fetch=originalFetch;
 if(mode==='423'){
  const before=fetchCount;
  assert.equal((await reloaded.sendItem(queued,false)).skipped,true);
  assert.equal(fetchCount,before);
 }
 fetchMode='success';
 assert.equal((await reloaded.sendItem(queued)).sent,true,mode);
}
console.log('NEXA Audit outbox functional + contract: PASS');
