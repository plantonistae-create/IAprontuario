/* NEXA v18.9.19 — offline-first persistent Audit outbox */
(()=>{
'use strict';
if(window.__NEXA_AUDIT_OUTBOX_V18_9_19__)return;
window.__NEXA_AUDIT_OUTBOX_V18_9_19__=true;
const DB='nexa-audit-outbox-v18919',STORE='items',ENCOUNTER_KEY='nexa-audit-open-encounter-v18919';
const RESET='#resetBtn,#nexaRadarResetBtn,#nfClear,#nfTopClear,#nexaNewCaseBtn,#nexaTopReset';
const AUDIT_SUBMIT_PATH='/functions/v1/submit-audit-case';
function auditSubmitUrl(){try{const c=client(),runtime=window.nexaClinicalRuntime18121||{},base=String(c?.supabaseUrl||runtime.supabaseUrl||''),path=String(runtime.appConfig?.submitAuditPath||AUDIT_SUBMIT_PATH);return base?base+path:path}catch{return AUDIT_SUBMIT_PATH}}
function publishableKey(){try{const c=client(),runtime=window.nexaClinicalRuntime18121||{};return String(c?.supabaseKey||runtime.publishableKey||'')}catch{return''}}
const SNAPSHOT_VERSION='final-v1',SEND_TIMEOUT_MS=12000,STALE_SENDING_MS=60000;
const KEYS=['queixa_principal','hda','comorbidades','antecedentes','medicacoes','alergias','hipotese_diagnostica','orientacoes_alta','sugestoes_perguntas','exame_fisico','sinais_vitais','conduta'];
let bypass=false,flushPromise=null,retryTimer=null,autoHandoffTimer=null,storeAdapter=null;
 const remotelyReconciled=new Map();const remoteRetryAfter=new Map();
// A 423 pauses automatic delivery for this source until a manual attempt or page reload.
const gateBlocked=new Set(),submitting=new Set();
const gateKey=(who,source)=>JSON.stringify([who,source]);
const blocked=item=>gateBlocked.has(gateKey(item.owner_user_id,item.source_consultation_id));
const clone=x=>{try{return structuredClone(x)}catch{return JSON.parse(JSON.stringify(x))}};
const uuid=()=>crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(16).slice(2)}`;
const nowIso=()=>new Date().toISOString();
function client(){try{return window.nexaClinicalSupabase18101||null}catch{return null}}
function currentAuth(){
  // The NEXA login defaults to an in-memory Supabase session. Never depend
  // on tokens in localStorage, which exist only with "Permanecer conectado".
  const profile=window.nexaClinicalRuntime18121?.getProfile?.();
  return{access:'',userId:String(profile?.id||'')};
}
async function sessionAuth(){const fallback=currentAuth(),c=client();if(c?.auth?.getSession)try{const{data,error}=await c.auth.getSession(),session=data?.session;if(!error&&session?.access_token)return{access:String(session.access_token),userId:String(session.user?.id||fallback.userId||'')}}catch{}return fallback}
function owner(){return currentAuth().userId}
function field(k){return String((k==='conduta'?document.getElementById('conductRecordText'):document.querySelector(`.field[data-key="${k}"] textarea`))?.value||'').trim()}
function collect(){const out={};for(const k of KEYS)out[k]=field(k);return out}
function valid(fields){const core=['queixa_principal','hda','exame_fisico','hipotese_diagnostica','conduta'].map(k=>String(fields?.[k]||'').trim()),meaningful=core.filter(v=>v.length>=5).length;return core[1].length>=20||(core[0].length>=5&&meaningful>=2)||meaningful>=3}
function redact(value){return String(value??'').replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g,'[E-MAIL REMOVIDO]').replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,'[CPF REMOVIDO]').replace(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9\s*)?\d{4}[-\s]?\d{4}\b/g,'[TELEFONE REMOVIDO]')}
function sanitize(fields){const out={};for(const[k,v]of Object.entries(fields||{})){if(/^(nome(?:_do)?_?paciente|patient_?name|cpf|rg|telefone|phone|celular|mobile|email|e_?mail|endereco|address|cep|documento|document_?id|patient_?id)$/i.test(k))continue;out[k]=typeof v==='string'?redact(v):Array.isArray(v)?v.map(x=>typeof x==='string'?redact(x):x):clone(v)}return out}
function destination(){try{return clone(window.nexaDestinationFlow18915?.state||{})}catch{return{}}}
function hypothesis(fields){return{ai:String(document.getElementById('aiHypothesisOriginal')?.textContent||'').trim(),final:String(document.getElementById('physicianHypothesis')?.value||fields.hipotese_diagnostica||'').trim(),cid:String(document.getElementById('physicianCid')?.value||'').trim()}}
function preferredHistoryId(){for(const candidate of [window.nexaEncounterAutosave18101?.currentEncounterId?.(),window.__NEXA_ACTIVE_ENCOUNTER_ID__,window.__NEXA_ACTIVE_HISTORY_ID__,window.nexaActiveHistoryId,document.documentElement?.dataset?.nexaEncounterId,document.documentElement?.dataset?.nexaHistoryId]){const id=String(candidate||'').trim();if(id)return id}return''}
function encounterStorageKey(userId){return`${ENCOUNTER_KEY}:${userId||'anon'}`}
function stableEncounterId(userId){const historyId=preferredHistoryId();if(historyId)return historyId;const key=encounterStorageKey(userId);let id='';try{id=sessionStorage.getItem(key)||''}catch{}if(!id){id=uuid();try{sessionStorage.setItem(key,id)}catch{}}return id}
function rotateEncounter(userId){try{window.nexaEncounterAutosave18101?.rotateEncounter?.()}catch{}try{sessionStorage.removeItem(encounterStorageKey(userId))}catch{}}
function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:'idempotency_key'})};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||new Error('Falha ao abrir outbox.'))})}
async function idbGet(key){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get(key);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close()})}
async function idbPut(item){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(clone(item));tx.oncomplete=()=>{db.close();resolve(clone(item))};tx.onerror=()=>{db.close();reject(tx.error||new Error('Falha ao persistir outbox.'))}})}
async function idbAll(){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close()})}
/* S9.3: with APP_CONFIG.localAtRestEncryption the audit snapshots (full clinical fields) are sealed with the per-owner vault key BEFORE they are persisted, in a NEW database (the legacy plaintext one is never modified;
   legacy rows are copied+verified on read, never deleted automatically). A sealing/storage failure rejects exactly like an IndexedDB failure did (the reset/handoff flows already handle that and keep the form). Docs: docs/NEXA_S93_AUTOSAVE_ENCRYPTION.md */
const atRest=ownerId=>{try{return !storeAdapter&&window.nexaLocalSealS93?.enabled?.(ownerId)===true}catch{return false}};   // flag AND vault pilot active (nexaLocalSealS93.enabled)
let sealedOutbox=null;
const sealed=()=>{if(sealedOutbox)return sealedOutbox;const S=window.nexaLocalSealS93;if(!S)throw Object.assign(new Error('LOCAL_AT_REST_UNAVAILABLE'),{code:'LOCAL_AT_REST_UNAVAILABLE'});
 return sealedOutbox=S.sealedStore({encDb:'nexa-audit-outbox-s93',store:'items',keyPath:'idempotency_key',queue:'audit-outbox-v18919',owner:owner,clear:r=>({state:String(r?.state||'')}),legacyOpen:openDb,legacyStore:STORE})};
/* Not active (non-pilot, or the pilot was switched off): the previous plaintext store, EXCEPT rows that were already sealed (kept readable and updated sealed) when the sealed database exists. Nothing is created or deleted. */
const useSealed=async(key,ownerId)=>{if(storeAdapter)return false;try{await window.nexaLocalAtRestReady?.()}catch{}if(atRest(ownerId))return true;try{const S=window.nexaLocalSealS93;if(!S||!(await sealed().present()))return false;return key===undefined?true:!!(await sealed().hasRow(key))}catch{return false}};
const store={get:async key=>storeAdapter?.get?storeAdapter.get(key):(await useSealed(key))?sealed().get(key):idbGet(key),put:async item=>storeAdapter?.put?storeAdapter.put(clone(item)):(await useSealed(item?.idempotency_key,item?.owner_user_id))?sealed().put(clone(item)):idbPut(item),all:async()=>storeAdapter?.all?storeAdapter.all():(await useSealed())?sealed().all():idbAll()};
async function buildSnapshot(reason='reset_safety_net'){const raw=collect();if(!valid(raw))return null;const who=owner();if(!who)throw new Error('Sessão clínica não identificada.');const source=stableEncounterId(who),version=SNAPSHOT_VERSION,key=`${source}:${version}`,captured=nowIso(),fields=sanitize(raw),h=hypothesis(fields),dest=destination();let originalNexa={};try{originalNexa=clone(typeof lastProcessedMeta!=='undefined'&&lastProcessedMeta?.originalNexaFields?lastProcessedMeta.originalNexaFields:{})}catch{}const payload={source_consultation_id:source,snapshot_version:version,idempotency_key:key,fields,core_context:{schema_version:'3',radar_learning:{engine_version:'nexa-radar-engine-20261026-syndromic-v2',frontend_version:'18.15.0',evidence_version:window.nexaRadar?.state?.radarMeta?.evidence_version||'unknown',provider:window.nexaRadar?.state?.radarMeta?.provider||'unknown',model_version:window.nexaRadar?.state?.radarMeta?.model_version||'unknown',prompt_version:window.nexaRadar?.state?.radarMeta?.prompt_version||'unknown',trace_truncated:window.nexaRadar?.state?.questionTraceTruncated===true,items:clone(window.nexaRadar?.state?.questionTrace||window.nexaRadar?.state?.items||window.radarState?.items||[]),answers:clone(window.nexaRadar?.snapshot().ledger||{})},radar_feedback:{actions:clone(window.nexaRadar?.snapshot().ledger||{})},hypothesis_validation:{status:'reviewed',ai:h.ai,final:h.final,cid:h.cid},destination:dest,learning_layers:{original_ai:{fields:originalNexa,hypothesis:h.ai},physician_final:{fields:clone(fields),hypothesis:h.final,cid:h.cid,destination:clone(dest)},audit_corrected:null},audit_submission_snapshot:{captured_at:captured,source_consultation_id:source,snapshot_version:version,idempotency_key:key,immutable_submission:false,capture_reason:reason,frontend_version:'18.10.1'}}};return{local_submission_id:uuid(),idempotency_key:key,source_consultation_id:source,snapshot_version:version,owner_user_id:who,captured_at:captured,state:'queued',attempt_count:0,last_attempt_at:null,next_attempt_at:null,last_error:null,payload:clone(payload)}}
let outboxWrites=Promise.resolve();
function serializeOutboxWrite(fn){const task=outboxWrites.then(fn);outboxWrites=task.catch(()=>{});return task}
function sameSnapshot(a,b){return !!a&&a.owner_user_id===b.owner_user_id&&a.captured_at===b.captured_at&&JSON.stringify(a.payload)===JSON.stringify(b.payload)}
async function enqueue(item){return serializeOutboxWrite(async()=>{const existing=await store.get(item.idempotency_key);if(existing?.state==='locked'){window.dispatchEvent(new CustomEvent('nexa:audit-submission-deduplicated',{detail:{idempotency_key:item.idempotency_key,locked:true}}));return clone(existing)}if(heldEncounterIds.has(item.source_consultation_id)){if(existing?.state==='sending')throw new Error('AUDIT_SENDING_IN_PROGRESS');const held={...clone(existing||{}),...clone(item),state:'held_conflict',last_error:'SOURCE_ENCOUNTER_REQUIRES_RECONCILIATION',next_attempt_at:null};return store.put(held)}if(existing?.state==='held_conflict'){const held={...clone(existing),...clone(item),state:'held_conflict',last_error:'SOURCE_ENCOUNTER_REQUIRES_RECONCILIATION',next_attempt_at:null};return store.put(held)}if(existing?.state==='locked'){window.dispatchEvent(new CustomEvent('nexa:audit-submission-deduplicated',{detail:{idempotency_key:item.idempotency_key,locked:true}}));return clone(existing)}if(existing){const refreshed={...clone(existing),...clone(item),state:'queued',attempt_count:Number(existing.attempt_count||0),last_attempt_at:existing.last_attempt_at||null,next_attempt_at:null,last_error:blocked(existing)?existing.last_error:null};const persisted=await store.put(refreshed);window.dispatchEvent(new CustomEvent('nexa:audit-outbox-refreshed',{detail:{idempotency_key:item.idempotency_key}}));return persisted}const persisted=await store.put(clone(item));window.dispatchEvent(new CustomEvent('nexa:audit-snapshot-created',{detail:{idempotency_key:item.idempotency_key}}));window.dispatchEvent(new CustomEvent('nexa:audit-outbox-queued',{detail:{idempotency_key:item.idempotency_key}}));return persisted})}
async function preserve(reason){const snap=await buildSnapshot(reason);return snap?enqueue(snap):null}
async function releaseHeldAfterReconciliation(id){
 const autosave=window.nexaEncounterAutosave18101;
 const saved=await autosave?.get?.(id);
 if(!saved||saved.owner_user_id!==owner()||saved.sync_state!=='synced')return false;
 const key=`${id}:${SNAPSHOT_VERSION}`,held=await store.get(key);
 if(!held||held.state!=='held_conflict'||held.owner_user_id!==owner())return false;
 // The old local copy may not match the physician's merge decision.
 // Never send it until all clinical fields match the reconciled record.
 for(const key of KEYS){
  if(String(held.payload?.fields?.[key]||'').trim()!==
     String(sanitize(saved.fields||{})[key]||'').trim())return false;
 }
 const released={...held,state:'queued',last_error:null,next_attempt_at:null};
 await store.put(released);
 heldEncounterIds.delete(id);
 window.dispatchEvent(new CustomEvent('nexa:audit-conflict-released',{detail:{encounter_id:id}}));
 void flush('conflict_reconciled');
 return true;
}
function authHeaders(auth){const access=String(auth?.access||'');if(!access)throw new Error('Sessão do NEXA Core indisponível.');const key=publishableKey();return{Authorization:`Bearer ${access}`,...(key?{apikey:key}:{}),'Content-Type':'application/json'}}
function backoff(attempt){const base=Math.min(300000,5000*Math.pow(2,Math.max(0,attempt-1))),jitter=Math.floor(Math.random()*Math.min(3000,Math.max(500,base*.15)));return base+jitter}
function due(item,now=Date.now()){const next=item?.next_attempt_at?new Date(item.next_attempt_at).getTime():0;return!next||next<=now}
async function sendItem(item,manual=true){
 if(!manual&&blocked(item))return{sent:false,skipped:true};
 if(item?.state==='held_conflict'||heldEncounterIds.has(item?.source_consultation_id))return{sent:false,held:true};
 // The audit endpoint requires a ready, persisted source. Never send a new
 // snapshot while its encounter is only in IndexedDB or still syncing.
 const encounterApi=window.nexaEncounterAutosave18101;
 const source=await encounterApi?.get?.(String(item.source_consultation_id||''));
 if(source&&source.owner_user_id===item.owner_user_id){
  if(source.sync_state==='conflict'){
   await holdConflictSnapshot(item);
   return{sent:false,held:true};
  }
  if(source.sync_state!=='synced'||source.encounter_state!=='ready_for_audit'){
   // The audit must not be abandoned when the source is still in IndexedDB.
   // Persist a retry deadline so scheduleRetry() can deliver it later.
   return serializeOutboxWrite(async()=>{
    const latest=await store.get(item.idempotency_key);
    if(latest?.state==='queued'&&sameSnapshot(latest,item)){
     const attempts=Number(latest.attempt_count||0)+1;
     const pending={...latest,attempt_count:attempts,last_error:'SOURCE_NOT_SYNCED',
       next_attempt_at:new Date(Date.now()+backoff(attempts)).toISOString()};
     await store.put(pending);
     return{sent:false,pending:true,reason:'SOURCE_NOT_SYNCED',item:pending};
    }
    return{sent:false,pending:true,reason:'SOURCE_NOT_SYNCED',item:latest};
   });
  }
 }
 const auth=await sessionAuth();
 if(!auth.userId||auth.userId!==String(item.owner_user_id||''))return{skipped:true};
 if(!manual&&blocked(item))return{sent:false,skipped:true};
 const key=gateKey(auth.userId,item.source_consultation_id);
 if(submitting.has(key))return{skipped:true};
 submitting.add(key);
 try{
  const attempt=Number(item.attempt_count||0)+1,start=nowIso();
  let working={...clone(item),state:'sending',attempt_count:attempt,last_attempt_at:start,last_error:null};
  const started=await serializeOutboxWrite(async()=>{
   const latest=await store.get(item.idempotency_key);
   if(latest&&(!sameSnapshot(latest,item)||['locked','held_conflict'].includes(latest.state)))return false;
   await store.put(working);return true;
  });
  if(!started)return{sent:false,stale:true};
  gateBlocked.delete(key);
  const saveResult=()=>serializeOutboxWrite(async()=>{
   const latest=await store.get(item.idempotency_key);
   if(!latest||!sameSnapshot(latest,item)||latest.state!=='sending')return false;
   await store.put(working);return true;
  });
  window.dispatchEvent(new CustomEvent('nexa:audit-submission-started',{detail:{idempotency_key:item.idempotency_key,attempt}}));
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort('audit-timeout'),SEND_TIMEOUT_MS);
  try{
   const response=await fetch(auditSubmitUrl(),{method:'POST',headers:authHeaders(auth),body:JSON.stringify(clone(item.payload)),signal:controller.signal}),data=await response.json().catch(()=>({}));
   if(response.status===423){gateBlocked.add(key);throw new Error(data?.error||'HTTP_423')}
   const terminal=data?.error==='ALREADY_REVIEWED',idempotent=data?.error==='ALREADY_SUBMITTED';
   if(!response.ok&&!idempotent&&!terminal)throw new Error(data?.error||`HTTP_${response.status}`);
   working={...working,state:terminal?'locked':'sent',sent_at:nowIso(),next_attempt_at:null,last_error:null,server_result:terminal?'ALREADY_REVIEWED':idempotent?'ALREADY_SUBMITTED':data?.updated?'updated':'accepted'};
   if(!(await saveResult()))return{sent:false,stale:true};
   window.dispatchEvent(new CustomEvent('nexa:audit-submission-success',{detail:{idempotency_key:item.idempotency_key,idempotent,locked:terminal,updated:data?.updated===true}}));
   return{sent:true,locked:terminal,item:working};
  }catch(error){
   const message=error?.name==='AbortError'||String(error||'').includes('audit-timeout')?'TIMEOUT':String(error?.message||error||'NETWORK_ERROR');
   working={...working,state:'queued',last_error:message,next_attempt_at:blocked(item)?null:new Date(Date.now()+backoff(attempt)).toISOString()};
   if(!(await saveResult()))return{sent:false,stale:true,error:message};
   window.dispatchEvent(new CustomEvent('nexa:audit-submission-failed',{detail:{idempotency_key:item.idempotency_key,error:message,attempt}}));
   return{sent:false,error:message,item:working};
  }finally{clearTimeout(timer)}
 }finally{submitting.delete(key)}
}
async function recoverStale(items){const t=Date.now();for(const item of items){const stale=x=>x?.state==='sending'&&t-new Date(x.last_attempt_at||0).getTime()>STALE_SENDING_MS;if(stale(item))await serializeOutboxWrite(async()=>{const latest=await store.get(item.idempotency_key);if(stale(latest))await store.put({...latest,state:'queued',last_error:'RECOVERED_STALE_SENDING',next_attempt_at:null})})}}
function scheduleRetry(items){clearTimeout(retryTimer);retryTimer=null;const auth=currentAuth();if(!auth.userId)return;const times=items.filter(x=>x.owner_user_id===auth.userId&&!['sent','locked','held_conflict'].includes(x.state)&&!blocked(x)&&x.next_attempt_at).map(x=>new Date(x.next_attempt_at).getTime()).filter(Number.isFinite);if(!times.length)return;const delay=Math.max(500,Math.min(...times)-Date.now());retryTimer=setTimeout(()=>flush('scheduled_retry'),Math.min(delay,300000))}
async function flush(reason='manual'){if(flushPromise)return flushPromise;flushPromise=(async()=>{const auth=await sessionAuth();if(!auth.userId||!auth.access)return{sent:0,pending:0,reason:'no_session'};let items=await store.all();await recoverStale(items);items=await store.all();let sent=0;const manual=reason==='manual'||reason==='manual_priority';for(const item of items.filter(x=>x.owner_user_id===auth.userId&&!['sent','locked','held_conflict'].includes(x.state)&&due(x)&&(manual||!blocked(x)))){const result=await sendItem(item,manual);if(result.sent)sent++}items=await store.all();scheduleRetry(items);return{sent,pending:items.filter(x=>x.owner_user_id===auth.userId&&!['sent','locked','held_conflict'].includes(x.state)).length,reason}})().finally(()=>{flushPromise=null});return flushPromise}
function toast(msg,bad=false){let x=document.getElementById('nexaAuditOutboxToast');if(!x){x=document.createElement('div');x.id='nexaAuditOutboxToast';x.style.cssText='position:fixed;z-index:40000;right:16px;bottom:92px;max-width:440px;padding:10px 12px;border-radius:10px;font:800 11px/1.35 system-ui;box-shadow:0 10px 28px rgba(0,0,0,.2)';document.body.appendChild(x)}x.textContent=msg;x.style.background=bad?'#fff0f1':'#eaf8f4';x.style.color=bad?'#8e2931':'#086f61';clearTimeout(x.__t);x.__t=setTimeout(()=>x.remove(),4200)}
async function ensureAuditSnapshotBeforeReset(){return preserve('reset_safety_net')}
// A remote version conflict is not an IndexedDB write failure. Preserve both
// records, hold the audit submission, and permit a new encounter only after
// the physician explicitly accepts continued local-only custody.
let resetting=false;
const heldEncounterIds=new Set();
async function holdConflictSnapshot(snap){
 if(!snap?.idempotency_key||!snap?.source_consultation_id)throw new Error('AUDIT_SNAPSHOT_NOT_SAVED');
 heldEncounterIds.add(snap.source_consultation_id);
 const existing=await store.get(snap.idempotency_key);
 if(!existing||existing.owner_user_id!==owner()||existing.source_consultation_id!==snap.source_consultation_id||
    existing.state==='locked'||existing.state==='sending')
  throw new Error('AUDIT_CONFLICT_CHECKPOINT_UNAVAILABLE');
 const held={...existing,state:'held_conflict',last_error:'SOURCE_ENCOUNTER_REQUIRES_RECONCILIATION',next_attempt_at:null};
 await store.put(held);
 const check=await store.get(snap.idempotency_key);
 if(!check||check.state!=='held_conflict'||check.source_consultation_id!==snap.source_consultation_id)
   throw new Error('AUDIT_CONFLICT_CHECKPOINT_UNAVAILABLE');
 window.dispatchEvent(new CustomEvent('nexa:audit-conflict-held',{detail:{encounter_id:snap.source_consultation_id}}));
 return check;
}
function performReset(target){
 const core=document.getElementById('resetBtn')||target;
 if(typeof core?.onclick!=='function')throw new Error('NATIVE_RESET_UNAVAILABLE');
 // Only invoke the single native reset. Extra synthetic clicks previously
 // propagated through multiple listeners, risking duplicate/new ghost cases.
 const originalConfirm=window.confirm;let cleared=false;
 const onReset=()=>{cleared=true};
 window.addEventListener('nexa:consultation-reset',onReset);
 try{window.confirm=()=>true;core.onclick.call(core)}
 finally{window.confirm=originalConfirm;window.removeEventListener('nexa:consultation-reset',onReset)}
 if(!cleared)throw new Error('RESET_NOT_CONFIRMED');
 // The hidden native button no longer receives synthetic clicks; perform
 // its intended viewport reset directly after the single confirmed cleanup.
 try{window.scrollTo?.({top:0,left:0,behavior:'smooth'})}catch{}
 return true;
}
async function beforeReset(el){
 if(resetting)return;
 resetting=true;
 const who=owner();
 try{
  const initialFields=collect(),hasClinical=Object.values(initialFields).some(v=>String(v||'').trim());
  const recorder=String(document.getElementById('recBtn')?.dataset?.recordingState||'');
  if(['recording','paused','stopped'].includes(recorder))throw new Error('TRANSCRIVA_OU_FINALIZE_O_AUDIO_ANTES_DE_LIMPAR');
  if(hasClinical&&typeof window.confirm==='function'&&!window.confirm(
   'Iniciar novo atendimento? A consulta atual será preservada localmente antes de limpar.'))return;
  const autosave=window.nexaEncounterAutosave18101;
  // A mesma coleta que o autosave grava (inclui exames e prescrição): comparar outra coisa perdia edição ou recusava ficha correta.
  const screen=()=>autosave?.collectFields?.()||collect();
  const same=(record,shown)=>Object.entries(shown).every(([key,value])=>String(record?.fields?.[key]||'').trim()===String(value).trim());
  let saved=null,snap=null,conflict=false,serverConfirmed=false,replaced=false;
  for(let round=1;;round++){
   if(round>8)throw new Error('A_FICHA_CONTINUA_MUDANDO');   // nunca gira para sempre: devolve o controle com a ficha na tela
   const shown=screen(),fields=collect(),changed=()=>JSON.stringify(screen())!==JSON.stringify(shown)||JSON.stringify(collect())!==JSON.stringify(fields),hasValid=valid(fields),previousSaved=saved,previousSnap=snap;
   snap=null;conflict=false;serverConfirmed=false;replaced=false;
   if(previousSaved||[...Object.values(shown),...Object.values(fields)].some(v=>String(v||'').trim())){
    if(!who||!autosave?.preserve)throw new Error('SALVAMENTO_LOCAL_INDISPONIVEL');
    // Do not assume a successful method call means that the currently visible
    // edits are in the saved revision.
    saved=await autosave.preserve('audit_final_checkpoint',{sync:false});
    if(!saved?.encounter_id||saved.owner_user_id!==who||
       (previousSaved&&saved.encounter_id!==previousSaved.encounter_id))
      throw new Error('CHECKPOINT_NOT_SAVED');
    if(changed())continue;
    if(!same(saved,shown))throw new Error('CHECKPOINT_FIELD_NOT_PERSISTED');
    const confirmed=await autosave.get?.(saved.encounter_id);
    if(!confirmed||confirmed.encounter_id!==saved.encounter_id||confirmed.owner_user_id!==who||
       Number(confirmed.local_revision||0)<Number(saved.local_revision||0))
      throw new Error('CHECKPOINT_NOT_VERIFIED');
    // Debounced autosaves can create a later local revision while the awaited
    // reset checkpoint is pending. Accept it ONLY if every current field still
    // matches the durable newer record, never by revision equality alone.
    if(changed())continue;
    if(!same(confirmed,shown))throw new Error('CHECKPOINT_FIELD_NEWER_VERSION_MISMATCH');
    conflict=confirmed.sync_state==='conflict'||saved.sync_state==='conflict';
    saved=confirmed;
    if(conflict){
      const previousAudit=await store.get(`${saved.encounter_id}:${SNAPSHOT_VERSION}`);
      if(previousAudit?.state==='sending')throw new Error('AUDIT_SENDING_IN_PROGRESS');
      if(previousAudit?.state==='locked')throw new Error('AUDIT_SNAPSHOT_LOCKED_OR_REVIEWED');
      heldEncounterIds.add(saved.encounter_id);
    }
   }
   if(hasValid){
    snap=await ensureAuditSnapshotBeforeReset();
    if(!snap?.idempotency_key||snap.owner_user_id!==who||
       (saved&&snap.source_consultation_id!==saved.encounter_id))
      throw new Error('AUDIT_SNAPSHOT_NOT_SAVED');
    const persisted=await store.get(snap.idempotency_key);
    if(changed())continue;
    if(!persisted||persisted.state==='locked'||persisted.owner_user_id!==who||
       !Object.entries(sanitize(fields)).every(([key,value])=>persisted.payload?.fields?.[key]===value))
      throw new Error('AUDIT_SNAPSHOT_LOCKED_OR_NOT_SAVED');
    if(conflict)await holdConflictSnapshot(snap);
   }else if(previousSnap){
    throw new Error('AUDIT_CHECKPOINT_NO_LONGER_VALID');
   }
   // Prefer a real server acknowledgement before clearing the on-screen case.
   // The already checked local and audit checkpoints remain durable if offline.
   if(saved&&!conflict&&autosave?.syncOne&&navigator.onLine!==false){
    try{await autosave.syncOne(saved)}catch(error){console.warn('NEXA server save pending',String(error?.message||error))}
    const latest=await autosave.get?.(saved.encounter_id);
    if(latest?.sync_state==='conflict'){
     conflict=true;
     if(snap)await holdConflictSnapshot(snap);
    }
    // A cópia local já foi conferida acima. Diferença aqui (ex.: outro aparelho mudou um campo) avisa, sem prender o médico.
    serverConfirmed=latest?.encounter_id===saved.encounter_id&&latest.owner_user_id===who&&latest.sync_state==='synced'&&
      Number(latest.local_revision||0)>=Number(saved.local_revision||0)&&same(latest,shown);
    replaced=!!latest&&!conflict&&!same(latest,shown);
   }
   if(changed())continue;
   if(replaced){
    if(typeof window.confirm==='function'&&!window.confirm('ATENÇÃO: a cópia guardada ficou DIFERENTE do que está na tela (outra aba ou outro aparelho mudou esta consulta). Cancele para conferir e salvar de novo. Iniciar outro atendimento mesmo assim?'))return;
   }else if(saved&&!conflict&&autosave?.syncOne&&!serverConfirmed&&typeof window.confirm==='function'&&
      !window.confirm('ATENÇÃO: o servidor ainda NÃO confirmou esta consulta. A cópia está preservada somente neste computador, e a auditoria permanece pendente. Não limpe os dados do navegador. Iniciar outro atendimento mantendo esta cópia para recuperação?'))return;
   if(conflict){
    if(typeof window.confirm==='function'&&!window.confirm(
     'A consulta tem um CONFLITO entre versões. A cópia local ficou preservada; o envio dessa cópia à auditoria ficará bloqueado até a reconciliação. Iniciar outra consulta sem apagar o conflito?'))return;
   }
   // An edit made during the final sync must receive its own durable checkpoint.
   if(owner()!==who)throw new Error('OWNER_CHANGED_DURING_CHECKPOINT');
   if(!changed())break;
  }
  performReset(el);
  rotateEncounter(who);
  // The recording screen needs an actual fresh encounter identity on reset.
  // Create it only after the previous consultation was durably checkpointed
  // and the visible form has been cleared; autosave no longer double-creates it.
  if(autosave?.startNew)await autosave.startNew('after_reset');
  if(conflict)toast('Novo atendimento iniciado. A consulta anterior está preservada e precisa de reconciliação.',true);
  else if(saved&&!serverConfirmed&&autosave?.syncOne)toast('Consulta preservada apenas neste computador. Servidor e auditoria pendentes: Histórico → Recuperar atendimento.',true);
  else if(snap)toast('Consulta confirmada no servidor e adicionada à fila de auditoria.');
  else if(saved)toast('Rascunho preservado localmente; ainda sem dados suficientes para auditoria.');
  if(!conflict)void flush('reset');
  void autosave?.flush?.('audit_final_checkpoint');
 }catch(error){
  console.error('NEXA reset checkpoint',String(error?.message||error));
  const code=String(error?.message||error||'');
  toast(code==='AUTH_RELOGIN_REQUIRED'?
    'Sessão expirada. Consulta não limpa. Preserve a cópia local e entre novamente.':
    'Consulta NÃO foi limpa: '+code+'. Verifique Histórico → Recuperar atendimento.',true);
 }finally{resetting=false}
}
async function manual(button){try{await window.nexaEncounterAutosave18101?.prioritize?.();const snap=await preserve('manual_priority');if(!snap)return toast('Não há conteúdo clínico suficiente para priorizar.',true);toast('Caso priorizado para Auditoria.');void flush('manual_priority');if(button){const text=button.textContent;button.textContent='Priorizado ✓';setTimeout(()=>{button.textContent=text},1500)}}catch(error){toast(error?.message||'Falha ao priorizar caso.',true)}}
async function automaticHandoff(reason='automatic'){try{const autosave=window.nexaEncounterAutosave18101;const fields=collect();if(valid(fields)&&autosave?.preserve){const saved=await autosave.preserve('audit_'+reason,{sync:false});if(saved?.sync_state==='conflict')return{pending:true,reason:'conflict'};}const snap=await preserve(reason);if(!snap)return null;void autosave?.flush?.('audit_'+reason);return await flush(reason)}catch(error){console.warn('NEXA audit automatic handoff pending',reason,error);return null}}
async function submitRemoteEncounter(row,auth,manual=true){const source=String(row?.encounter_id||'');if(!source)return{skipped:true};const key=gateKey(auth.userId,source);if(submitting.has(key)||(!manual&&gateBlocked.has(key)))return{skipped:true};submitting.add(key);gateBlocked.delete(key);const controller=new AbortController(),timer=setTimeout(()=>controller.abort('audit-reconcile-timeout'),SEND_TIMEOUT_MS);try{const response=await fetch(auditSubmitUrl(),{method:'POST',headers:authHeaders(auth),signal:controller.signal,body:JSON.stringify({source_consultation_id:source,snapshot_version:SNAPSHOT_VERSION,audit_priority:Number(row?.audit_priority||0),core_context:{audit_submission_snapshot:{capture_reason:'remote_reconcile',frontend_version:'18.10.2'}}})}),data=await response.json().catch(()=>({}));if(response.status===423){gateBlocked.add(key);const error=data?.error||'HTTP_423';await serializeOutboxWrite(async()=>{const pending=await store.get(`${source}:${SNAPSHOT_VERSION}`);if(pending?.owner_user_id===auth.userId&&pending.state==='queued')await store.put({...pending,last_error:error,next_attempt_at:null})});return{sent:false,error}}if(response.ok||data?.error==='ALREADY_SUBMITTED'||data?.error==='ALREADY_REVIEWED')return{sent:true,idempotent:data?.error==='ALREADY_SUBMITTED',locked:data?.error==='ALREADY_REVIEWED'};return{sent:false,error:data?.error||`HTTP_${response.status}`}}catch(error){return{sent:false,error:error?.name==='AbortError'?'TIMEOUT':String(error?.message||error||'NETWORK_ERROR')}}finally{clearTimeout(timer);submitting.delete(key)}}
async function reconcileRemoteReady(limit=10){
 const auth=await sessionAuth(),c=client();
 if(!auth.userId||!auth.access||!c?.from)return{processed:0,sent:0,reason:'no_session'};
 const {data,error}=await c.from('consultation_history')
  .select('encounter_id,audit_priority,updated_at,sync_version')
  .eq('user_id',auth.userId).eq('encounter_state','ready_for_audit')
  .order('updated_at',{ascending:false}).limit(Math.max(1,Math.min(20,Number(limit||10))));
 if(error)return{processed:0,sent:0,error:String(error.message||error)};
 let sent=0,failed=0,skipped=0;
 for(const row of data||[]){
  const id=String(row.encounter_id||'');
  const key=auth.userId+':'+id+':'+String(row.sync_version??'0');
  if(remotelyReconciled.has(key)||(remoteRetryAfter.get(key)||0)>Date.now()){skipped++;continue}
  const r=await submitRemoteEncounter(row,auth,false);
  if(r.sent){sent++;remotelyReconciled.set(key,true);remoteRetryAfter.delete(key)}
  else if(!r.skipped){failed++;if(!gateBlocked.has(gateKey(auth.userId,id)))remoteRetryAfter.set(key,Date.now()+120000)}
 }
 window.dispatchEvent(new CustomEvent('nexa:audit-remote-reconciled',{detail:{processed:(data||[]).length,sent,failed,skipped}}));
 return{processed:(data||[]).length,sent,failed,skipped};
}
function scheduleAutomaticHandoff(reason='stable_encounter'){clearTimeout(autoHandoffTimer);autoHandoffTimer=setTimeout(()=>{void automaticHandoff(reason);void reconcileRemoteReady(10)},1500)}
const AUTO_TRANSITION='#nexaHomeNav,[data-desk="home"],[data-quick="history"],[data-desk="history"],#navAuditBtn,#navProtocolsBtn,#navAdminBtn,#coreAdminBtn,#logoutBtn';
function bind(){document.addEventListener('click',event=>{const reset=event.target?.closest?.(RESET);if(reset){if(bypass){event.stopImmediatePropagation();return}event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();beforeReset(reset);return}const manualButton=event.target?.closest?.('#submitAuditBtn');if(manualButton){event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();manual(manualButton);return}if(event.target?.closest?.(AUTO_TRANSITION)){void automaticHandoff('navigation');void reconcileRemoteReady(10)}},true);addEventListener('online',()=>{void flush('online');void reconcileRemoteReady(10)});addEventListener('focus',()=>{void flush('focus');void reconcileRemoteReady(10)});addEventListener('pagehide',()=>void preserve('pagehide'));document.addEventListener('visibilitychange',()=>{if(document.hidden)void automaticHandoff('visibility_hidden');else{void flush('visible');void reconcileRemoteReady(10)}});addEventListener('nexa:encounter-synced',event=>{if(event?.detail?.state==='ready_for_audit'){
 // Existing source just received its own server ACK. Clear only that item's
 // backoff; wait for an in-flight audit flush to finish, then deliver it.
 void (async()=>{
  try{
   const encounterId=String(event?.detail?.encounter_id||'');
   const key=encounterId+':'+SNAPSHOT_VERSION;
   const item=await store.get(key);
   if(item?.owner_user_id===owner()&&item.state==='queued'&&item.last_error==='SOURCE_NOT_SYNCED')
    await store.put({...item,next_attempt_at:null,last_error:null});
   if(flushPromise)await flushPromise;
   await flush('encounter-server-ack');
  }catch(error){console.warn('NEXA audit server ACK deferred',String(error?.message||error))}
 })();
}});addEventListener('nexa:encounter-conflict-resolved',event=>{const id=String(event?.detail?.encounter_id||'');if(id)void releaseHeldAfterReconciliation(id).catch(()=>{})});addEventListener('nexa:clinical-structured',()=>scheduleAutomaticHandoff('structured_after_review'));addEventListener('nexa:audit-outbox-flush-request',()=>{void flush('event');void reconcileRemoteReady(10)});setTimeout(()=>{void flush('startup');void reconcileRemoteReady(10)},1800)}
bind();window.ensureAuditSnapshotBeforeReset=ensureAuditSnapshotBeforeReset;window.nexaAuditOutbox18919={migrateLegacy:()=>atRest()?sealed().migrate():Promise.resolve(null),purgeLegacyPlaintext:o=>atRest()?sealed().purgeLegacy(o):Promise.reject(new Error("LOCAL_AT_REST_DISABLED")),beforeReset,holdConflictSnapshot,releaseHeldAfterReconciliation,buildSnapshot,snapshot:buildSnapshot,preserve,enqueue,flush,sendItem,reconcileRemoteReady,submitRemoteEncounter,get:store.get,put:store.put,all:store.all,valid,sanitize,owner,stableEncounterId,rotateEncounter,currentAuth,sessionAuth,backoff,due,performReset,setStoreAdapter:adapter=>{storeAdapter=adapter||null},constants:{DB,STORE,SNAPSHOT_VERSION,SEND_TIMEOUT_MS,STALE_SENDING_MS,AUDIT_SUBMIT_PATH}};
})();
