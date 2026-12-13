/* NEXA V5.16 (LAB-VALIDATED, NOT DEPLOYED) — versioned capture of the assistance record: audio references, original transcript, structured/corrected fields, Radar,
 * physician edits and provenance, appended to a server-side hash chain (see labs/nexa-v515/capture.lab.sql).
 * PRESERVATION ONLY: nothing here exports, trains, audits or authorizes anything; the server answers training_authorized:false on every record.
 * Never blocks the clinical UI: record() only writes to a local persistent queue; sending is best-effort, ordered, resumable after reload/crash,
 * and 'synced' is shown only after a server readback (chain verified AND the last records equal what was sent).
 * S9.1: every queue record is ENCRYPTED before it is persisted (AES-GCM, the vault's non-extractable per-owner key, AAD = owner|queue|record id|seq; see nexa-audio-checkpoint-p0.js).
 * Only id, seq, owner hash, kind, ciphertext size, UTC day, attempts and an error code stay in clear. Storage/encryption failure fails CLOSED for this queue only (captureStorageFailed).
 * Legacy plaintext rows (S9.0 pilot builds) are copied into the encrypted store and marked 'migrated', never deleted automatically (purgeLegacyPlaintext({confirm:true}) is explicit).
 * Docs: docs/NEXA_S91_ENCRYPTED_QUEUE.md */
(()=>{
'use strict';
if(window.nexaCaptureV516)return;
const DB='nexa-capture-queue-v516',DBV=2,LEGACY='events',ENC='enc',META='meta',QUEUE='capture-queue',UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS=['audio_ref','transcript_provisional','transcript_final','transcript_corrected','clinical_fields','radar','physician_edit','provenance'];
const TEXT={local_only:'Registro versionado: guardado só neste aparelho (cifrado)',sending:'Registro versionado: enviando…',retry:'Registro versionado: sem confirmação do servidor — nova tentativa automática',synced:'Registro versionado: confirmado no servidor ✓',attention:'ATENÇÃO: registro versionado não confirmado',storage_failed:'ATENÇÃO: o registro versionado não pôde ser guardado cifrado neste aparelho (a consulta continua normalmente)'};
let cfg=null,opened=null,pumping=null,timer=null,dirty=false,failed=false,failCode=null,unreadable=0;
const unconfirmedWrites=new Set();   // S9.2 (Codex S9.0 semantics): owners whose write was rejected this session keep the visible warning even after later writes succeed
const migrating=new Map(),te=new TextEncoder(),td=new TextDecoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',te.encode(t)));
function stable(v){if(Array.isArray(v))return'['+v.map(stable).join(',')+']';if(v&&typeof v==='object')return'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';return JSON.stringify(v)}
const same=(a,b)=>stable(a)===stable(b);
function db(){return opened||(opened=new Promise((res,rej)=>{
 const r=indexedDB.open(DB,DBV);
 r.onupgradeneeded=()=>{const d=r.result;   // v1 = plaintext 'events' (kept untouched as the legacy store); v2 adds the encrypted store and a seq counter
  if(!d.objectStoreNames.contains(LEGACY)){const s=d.createObjectStore(LEGACY,{keyPath:'id',autoIncrement:true});s.createIndex('by_enc','key')}
  if(!d.objectStoreNames.contains(ENC)){const s=d.createObjectStore(ENC,{keyPath:'rid'});s.createIndex('by_owner','oh');s.createIndex('by_seq','seq')}
  if(!d.objectStoreNames.contains(META))d.createObjectStore(META,{keyPath:'k'})};
 r.onsuccess=()=>{const d=r.result;d.onversionchange=()=>{try{d.close()}catch{}opened=null};res(d)};
 r.onerror=()=>{opened=null;rej(r.error||new Error('CAPTURE_IDB_OPEN_FAILED'))};
 r.onblocked=()=>{opened=null;rej(new Error('CAPTURE_IDB_BLOCKED'))}}))}
const tx=async(store,mode,fn)=>{const d=await db(),t=d.transaction(store,mode);let out;const done=new Promise((ok,bad)=>{t.oncomplete=()=>ok(out);t.onabort=t.onerror=()=>bad(t.error||new Error('CAPTURE_IDB_FAILED'))});out=await fn(t.objectStore(store));return done};
const rq=r=>new Promise((ok,bad)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error)});
const vault=()=>{const v=window.nexaAudioCheckpointP0;if(!v||typeof v.encryptRecord!=='function'||typeof v.decryptRecord!=='function')throw new Error('CAPTURE_VAULT_UNAVAILABLE');return v};
function badge(state,owner){if(owner&&unconfirmedWrites.has(owner))state='storage_failed';const el=document.getElementById('nexaCaptureBadge');if(el){el.hidden=false;el.dataset.state=state;el.textContent=TEXT[state]}try{window.dispatchEvent(new CustomEvent('nexa:capture-state',{detail:{state,text:TEXT[state]}}))}catch{}}
/* ---- fail-closed state: affects ONLY this queue; the recorder and the UI never wait on it ---- */
function setFailed(e){const code=String(e&&(e.name&&e.name!=='Error'?e.name:e.message)||e).replace(/[^A-Za-z0-9_]/g,'').slice(0,48)||'UNKNOWN';
 if(!failed){failed=true;failCode=code;try{console.warn('[nexa-capture] captureStorageFailed: record NOT stored (fail closed, consultation continues):',code)}catch{}try{document.documentElement.dataset.nexaCaptureStorageFailed='1'}catch{}badge('storage_failed')}}
function clearFailed(){if(failed){failed=false;failCode=null;try{delete document.documentElement.dataset.nexaCaptureStorageFailed}catch{}}}
/* ---- encrypted rows ---- */
const plainOf=ev=>JSON.stringify({ownerId:ev.ownerId,encounterId:ev.encounterId,kind:ev.kind,payload:ev.payload,queuedAt:ev.queuedAt});
async function seal(ev,rid,seq){
 const c=await vault().encryptRecord({ownerId:ev.ownerId,queue:QUEUE,recordId:rid,seq,plaintext:plainOf(ev)});
 return{rid,seq,oh:await sha(ev.ownerId),kind:ev.kind,size:c.ct.length,day:new Date(ev.queuedAt).toISOString().slice(0,10),v:1,iv:c.iv,ct:c.ct,attempts:0,lastError:null};
}
async function open(row,owner){
 const o=JSON.parse(td.decode(await vault().decryptRecord({ownerId:owner,queue:QUEUE,recordId:row.rid,seq:row.seq,iv:row.iv,ct:row.ct})));
 if(!o||o.ownerId!==owner||o.kind!==row.kind||!KINDS.includes(o.kind))throw new Error('CAPTURE_RECORD_MISMATCH');   // kind/owner in clear are not authenticated by themselves: cross-check against the authenticated plaintext
 return o;
}
const reserveSeq=()=>tx(META,'readwrite',async s=>{const cur=await rq(s.get('seq')),n=(cur&&cur.n||0)+1;s.put({k:'seq',n});return n});
async function readOwner(owner){   // decrypted events of THIS owner only, in seq order; unreadable rows are counted, never deleted. Nothing decrypted is cached.
 await ensureMigrated(owner);
 const oh=await sha(owner),rows=(await tx(ENC,'readonly',s=>rq(s.index('by_owner').getAll(oh)))).sort((a,b)=>a.seq-b.seq),out=[];let bad=0;
 for(const r of rows){try{const o=await open(r,owner);out.push({rid:r.rid,seq:r.seq,ownerId:o.ownerId,encounterId:o.encounterId,kind:o.kind,payload:o.payload,queuedAt:o.queuedAt,attempts:r.attempts||0,lastError:r.lastError||null})}catch{bad++}}
 unreadable=bad;return {events:out,unreadable:bad};
}
/* ---- legacy plaintext migration (S9.0 pilot builds): copy -> verify decrypt==original hash -> mark 'migrated'. NEVER deletes. ---- */
const legacyEv=l=>({ownerId:l.ownerId,encounterId:l.encounterId,kind:l.kind,payload:l.payload,queuedAt:l.queuedAt});
const legacyValid=l=>!!l&&UUID.test(String(l.ownerId))&&UUID.test(String(l.encounterId))&&KINDS.includes(l.kind)&&!!l.payload&&typeof l.payload==='object'&&Number.isFinite(l.queuedAt);
async function migrateLegacy(owner){
 const rows=(await tx(LEGACY,'readonly',s=>rq(s.getAll()))).filter(l=>l.ownerId===owner&&!l.migrated&&!l.migrationError).sort((a,b)=>a.id-b.id),oh=(await sha(owner)).slice(0,12),res={migrated:0,failed:0};
 for(const l of rows){
  if(!legacyValid(l)){await tx(LEGACY,'readwrite',s=>{s.put({...l,migrationError:'invalid_shape'})});res.failed++;continue}
  const ev=legacyEv(l),rid='lg-'+oh+'-'+l.id,h=await sha(stable(ev));
  let row=await tx(ENC,'readonly',s=>rq(s.get(rid)));
  if(!row){const seq=await reserveSeq();row=await seal(ev,rid,seq);row.attempts=l.attempts||0;row.lastError=l.lastError||null;
   try{await tx(ENC,'readwrite',s=>{s.add(row)})}catch(e){if(!e||e.name!=='ConstraintError')throw e;row=await tx(ENC,'readonly',s=>rq(s.get(rid)))}}   // idempotent after a crash between the steps
  let ok=false;try{ok=await sha(stable(legacyEv(await open(row,owner))))===h}catch{}
  if(!ok){await tx(LEGACY,'readwrite',s=>{s.put({...l,migrationError:'verify_failed'})});res.failed++;continue}
  await tx(LEGACY,'readwrite',s=>{s.put({...l,migrated:{rid,sha256:h,day:new Date().toISOString().slice(0,10)}})});res.migrated++;
 }
 return res;
}
function ensureMigrated(owner){if(!migrating.has(owner)){const p=migrateLegacy(owner).catch(e=>{migrating.delete(owner);throw e});migrating.set(owner,p)}return migrating.get(owner)}
async function purgeLegacyPlaintext(args){   // EXPLICIT, owner-confirmed. Never called by the app. Deletes only legacy rows whose encrypted copy re-verifies right now.
 if(!args||args.confirm!==true)throw new Error('LEGACY_PURGE_CONFIRM_REQUIRED');
 const owner=cfg?cfg.owner():null;if(!owner||!UUID.test(String(owner)))throw new Error('LEGACY_PURGE_OWNER_REQUIRED');
 migrating.delete(owner);await ensureMigrated(owner);
 const rows=(await tx(LEGACY,'readonly',s=>rq(s.getAll()))).filter(l=>l.ownerId===owner&&l.migrated),del=[];let kept=0;
 for(const l of rows){let ok=false;try{const row=await tx(ENC,'readonly',s=>rq(s.get(l.migrated.rid)));ok=!!row&&await sha(stable(legacyEv(await open(row,owner))))===l.migrated.sha256&&l.migrated.sha256===await sha(stable(legacyEv(l)))}catch{}
  if(ok)del.push(l.id);else kept++}
 await tx(LEGACY,'readwrite',s=>{for(const id of del)s.delete(id)});
 return{purged:del.length,keptUnverified:kept};
}
function configure(c){if(c===null){cfg=null;clearTimeout(timer);return}
 if(c&&c.localOnly===true){if(typeof c.owner!=='function')throw new Error('CAPTURE_CONFIG_INVALID');cfg=c;return}   // S9.0: queue locally, never send (no transport). Replaced by a real configure() when remote preservation starts; queued events then flow in order.
 if(!c||['append','readChain','verifyChain'].some(k=>typeof c.transport?.[k]!=='function')||typeof c.owner!=='function')throw new Error('CAPTURE_CONFIG_INVALID');cfg=c}
// Local, ordered, durable AND ENCRYPTED before any network attempt. Never throws into the caller's UI path.
async function record(kind,payload,{encounterId,expectedOwner}={}){
 let owner=null;
 try{
  if(!KINDS.includes(kind)||!payload||typeof payload!=='object'||Array.isArray(payload)||!UUID.test(String(encounterId||'')))return false;
  owner=cfg?cfg.owner():null;if(!owner||!UUID.test(String(owner)))return false; if(expectedOwner&&expectedOwner!==owner)return false;   /* S10.3: an event produced for another owner is never written under the current one */                        // no authenticated owner => nothing is queued under a guessed identity
  const body=JSON.stringify(payload);if(body.length>200000){unconfirmedWrites.add(owner);setFailed(new Error('CAPTURE_RECORD_TOO_LARGE'));badge('storage_failed',owner);return false}   // S9.3 (Codex 9295d74): the size limit is kept, but a refused record is surfaced instead of silently staying local_only
  const ev={ownerId:owner,encounterId:encounterId.toLowerCase(),kind,payload:JSON.parse(body),queuedAt:Date.now()};
  try{
   await ensureMigrated(owner);                       // legacy rows are copied first so ordering (seq) is preserved
   const rid=crypto.randomUUID(),seq=await reserveSeq(),row=await seal(ev,rid,seq);
   await tx(ENC,'readwrite',s=>{s.add(row)});
  }catch(e){if(owner)unconfirmedWrites.add(owner);setFailed(e);badge('storage_failed',owner);return false}                // FAIL CLOSED: never fall back to plaintext, never throw into the caller
  clearFailed();dirty=true;badge(cfg&&cfg.localOnly!==true?'sending':'local_only',owner);schedule(0);return true;
 }catch(e){try{setFailed(e)}catch{}return false}
}
async function nextSeq(enc){const chain=await cfg.transport.readChain(enc);return {chain,next:chain.length+1}}
async function sendOne(ev){
 let {chain,next}=await nextSeq(ev.encounterId);
 // Idempotent resume: if this exact record is already the next-to-last... find it anywhere at/after the queue's own position (same kind + deep-equal payload)
 const already=chain.find(r=>r.kind===ev.kind&&same(r.payload,ev.payload)&&r.seq>=(ev.minSeq||1));
 if(already)return already;
 const res=await cfg.transport.append(ev.encounterId,ev.kind,ev.payload,next);
 if(res&&res.appended===true)return {seq:res.seq,record_digest:res.record_digest,kind:ev.kind,payload:ev.payload};
 if(res&&res.reason==='SEQUENCE_CONFLICT'&&Number.isSafeInteger(res.next_seq)){const again=await cfg.transport.append(ev.encounterId,ev.kind,ev.payload,res.next_seq);if(again&&again.appended===true)return {seq:again.seq,record_digest:again.record_digest,kind:ev.kind,payload:ev.payload}}
 throw new Error('CAPTURE_APPEND_REFUSED_'+String(res&&res.reason||'UNKNOWN').replace(/[^A-Z_]/g,'').slice(0,40));
}
async function readback(enc,sent){   // 'synced' only if the server's verified chain actually contains what we sent
 const v=await cfg.transport.verifyChain(enc);if(!v||v.valid!==true)throw new Error('CAPTURE_CHAIN_INVALID');
 const chain=await cfg.transport.readChain(enc);
 for(const s of sent){const r=chain.find(x=>x.seq===s.seq);if(!r||r.kind!==s.kind||!same(r.payload,s.payload)||r.record_digest!==s.record_digest)throw new Error('CAPTURE_READBACK_MISMATCH')}
 return v;
}
async function pump(){
 if(pumping){dirty=true;return pumping}                 // a record queued while a pass is running is picked up by the loop below, never left behind
 pumping=(async()=>{ do{dirty=false;await pass()}while(dirty); })().finally(()=>{pumping=null});
 return pumping;
}
async function pass(){
 {
  if(!cfg||cfg.localOnly===true)return;const owner=cfg.owner();if(!owner)return;
  let snapshot;try{snapshot=await readOwner(owner)}catch(e){setFailed(e);schedule(30000);return}
  const {events,unreadable:unconfirmed}=snapshot;
  if(!events.length){if(unconfirmed)badge('attention',owner);return}
  const byEnc=new Map();for(const e of events){(byEnc.get(e.encounterId)||byEnc.set(e.encounterId,[]).get(e.encounterId)).push(e)}
  let failedSend=false;
  for(const [enc,list] of byEnc){
   const sent=[];
   for(const ev of list){
    try{badge('sending',owner);sent.push({...await sendOne(ev),rid:ev.rid})}
    catch(e){failedSend=true;const attempts=ev.attempts+1,lastError=String(e.message||e).replace(/[^A-Za-z0-9_ .-]/g,'').slice(0,60);
     try{await tx(ENC,'readwrite',async s=>{const cur=await rq(s.get(ev.rid));if(cur)s.put({...cur,attempts,lastError})})}catch{}   // only clear metadata changes: the ciphertext row is untouched
     badge(attempts>=8?'attention':'retry',owner);break}
   }
   if(sent.length){try{await readback(enc,sent);await tx(ENC,'readwrite',s=>{for(const x of sent)s.delete(x.rid)})}catch(e){failedSend=true;badge('retry',owner)}}
  }
  if(failedSend)schedule(Math.min(30000,2000));
  else if(unconfirmed)badge('attention',owner);
  else if(!dirty)badge('synced',owner);
 }
}
function schedule(ms){clearTimeout(timer);timer=setTimeout(()=>{pump().catch(()=>{})},ms)}
window.addEventListener('online',()=>schedule(0));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')schedule(0)});
const countRows=async()=>(await tx(ENC,'readonly',s=>rq(s.count())))+(await tx(LEGACY,'readonly',s=>rq(s.getAll()))).filter(l=>!l.migrated).length;
const resume=async()=>{schedule(0);return countRows()};
const pending=async()=>{const owner=cfg?cfg.owner():null;if(!owner)return[];return(await readOwner(owner)).events.map(e=>({kind:e.kind,encounterId:e.encounterId,attempts:e.attempts,lastError:e.lastError}))};
const digestFields=async f=>sha(stable(f));
const configured=()=>!!cfg&&cfg.localOnly!==true;   // 'configured' = a real transport exists (drives the transcript opt-in header); local-only does NOT
const localOnlyActive=()=>!!cfg&&cfg.localOnly===true;   // S9.1: true only in the pilot's local-only mode (drives the transcript body-field opt-in)
const localOnly=owner=>{if(cfg)return false;configure({localOnly:true,owner});return true};   // S9.0: pilot-only, idempotent; never overrides a real configuration
/* read-only, for the owner-initiated export: decrypted through the vault, ONLY for the currently authenticated owner. Legacy rows that could not be migrated are still returned (they are already plaintext at rest). */
async function events(ownerId){
 const owner=cfg?cfg.owner():null;if(!owner||String(owner).toLowerCase()!==String(ownerId).toLowerCase())throw new Error('CAPTURE_OWNER_NOT_ACTIVE');
 let enc=[];try{enc=(await readOwner(owner)).events}catch(e){setFailed(e);throw e}
 const legacy=(await tx(LEGACY,'readonly',s=>rq(s.getAll()))).filter(l=>l.ownerId===owner&&!l.migrated&&legacyValid(l)).sort((a,b)=>a.id-b.id).map(legacyEv);
 return[...legacy,...enc.map(e=>({ownerId:e.ownerId,encounterId:e.encounterId,kind:e.kind,payload:e.payload,queuedAt:e.queuedAt}))];
}
/* logout / account switch: stop timers and drop in-memory migration state. Nothing decrypted is ever cached, and NOTHING is deleted: the encrypted rows stay for their owner. */
function lock(){clearTimeout(timer);timer=null;dirty=false;unreadable=0;migrating.clear()}
const state=()=>({captureStorageFailed:failed,reason:failCode,unreadableRecords:unreadable});
window.nexaCaptureV516=Object.freeze({configure,configured,localOnly,localOnlyActive,events,record,pump,resume,pending,digestFields,lock,state,migrateLegacy:async()=>{const o=cfg?cfg.owner():null;if(!o||!UUID.test(String(o)))throw new Error('CAPTURE_OWNER_NOT_ACTIVE');return migrateLegacy(o)},   // explicit + idempotent (copy/verify/mark, never delete)
purgeLegacyPlaintext,get captureStorageFailed(){return failed},KINDS,TEXT,mode:'lab_validated_not_deployed',trainingAuthorized:false});
})();
