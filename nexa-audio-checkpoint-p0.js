/* NEXA P0 G1 — encrypted, owner-scoped browser audio checkpoints.
 * Draft only. DOES NOT transmit audio, grant consent, or authorize AI egress.
 * AES-GCM key is non-extractable but persisted in this browser's IndexedDB;
 * same-origin code and device loss remain risks. A server backup is separate.
 */
(()=>{
'use strict';
if(window.nexaAudioCheckpointP0)return;
const NAME='nexa-audio-checkpoint-p0',VERSION=1;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const valid=(v,label)=>{if(typeof v!=='string'||!UUID.test(v))throw Error('AUDIO_'+label+'_INVALID');return v};
const scope=({ownerId,encounterId,sessionId})=>({
  ownerId:valid(ownerId,'OWNER'),encounterId:valid(encounterId,'ENCOUNTER'),
  sessionId:valid(sessionId,'SESSION')
});
const digest=b=>crypto.subtle.digest('SHA-256',b).then(h=>
  Array.from(new Uint8Array(h),n=>n.toString(16).padStart(2,'0')).join(''));
const bufferToHex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const txDone=t=>new Promise((ok,bad)=>{
  t.oncomplete=()=>ok();t.onerror=()=>bad(t.error||Error('AUDIO_IDB_FAILED'));
  t.onabort=()=>bad(t.error||Error('AUDIO_IDB_ABORT'));
});
const req=r=>new Promise((ok,bad)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error||Error('AUDIO_IDB_REQUEST_FAILED'))});
let opened;
function db(){
 if(!opened)opened=new Promise((resolve,reject)=>{
   if(!globalThis.crypto?.subtle||!globalThis.indexedDB){reject(Error('AUDIO_SECURE_STORAGE_UNAVAILABLE'));return}
   const r=indexedDB.open(NAME,VERSION);
   r.onupgradeneeded=()=>{
     const d=r.result;
     if(!d.objectStoreNames.contains('keys'))d.createObjectStore('keys',{keyPath:'ownerId'});
     if(!d.objectStoreNames.contains('sessions')){
       const s=d.createObjectStore('sessions',{keyPath:'sessionId'});
       s.createIndex('by_owner','ownerId',{unique:false});
     }
     if(!d.objectStoreNames.contains('chunks')){
       const c=d.createObjectStore('chunks',{keyPath:'id'});
       c.createIndex('by_session','sessionId',{unique:false});
     }
   };
   r.onsuccess=()=>resolve(r.result);
   r.onerror=()=>reject(r.error||Error('AUDIO_DB_OPEN_FAILED'));
   r.onblocked=()=>reject(Error('AUDIO_DB_BLOCKED'));
 }).catch(error=>{opened=null;throw error});
 return opened;
}
async function read(table,id){const d=await db(),t=d.transaction(table,'readonly');return req(t.objectStore(table).get(id))}
async function add(table,row){
 const d=await db(),t=d.transaction(table,'readwrite'),done=txDone(t);
 const request=t.objectStore(table).add(row);
 let requestError=null;
 request.onerror=()=>{requestError=request.error};
 try{await done}catch(error){throw requestError||error}
}
async function put(table,row){
 const d=await db(),t=d.transaction(table,'readwrite'),done=txDone(t);
 t.objectStore(table).put(row);await done;
}
async function ownerKey(ownerId,{create=false}={}){
 const stored=await read('keys',ownerId);if(stored?.key)return stored.key;
 if(!create)throw Error('AUDIO_KEY_MISSING');
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 try{await add('keys',{ownerId,key})}catch(e){
  if(e?.name!=='ConstraintError')throw e;
 }
 const saved=await read('keys',ownerId);
 if(!saved?.key)throw Error('AUDIO_KEY_NOT_PERSISTED');
 return saved.key;
}
const aad=(identity,seq,mime)=>new TextEncoder().encode(
  [identity.ownerId,identity.encounterId,identity.sessionId,String(seq),mime].join('|'));
async function begin(args){
 const i=scope(args);
 void requestPersistence();   // V5.23: best-effort; asks the browser not to evict the vault under storage pressure (iOS/Safari and Chrome may still refuse)
 const prior=await read('sessions',i.sessionId);
 if(prior){
  if(prior.ownerId!==i.ownerId||prior.encounterId!==i.encounterId)
    throw Error('AUDIO_SESSION_OWNER_MISMATCH');
  if(prior.finalized)throw Error('AUDIO_SESSION_ALREADY_FINALIZED');
  if(prior.mime!==String(args.mime||'audio/webm'))throw Error('AUDIO_SESSION_MIME_MISMATCH');
  await ownerKey(i.ownerId);
  return {sessionId:i.sessionId,existing:true};
 }
 await ownerKey(i.ownerId,{create:true});
 const mime=String(args.mime||'audio/webm');
 try{
  await add('sessions',{...i,mime,createdAt:new Date().toISOString(),finalized:false});
 }catch(error){
  if(error?.name!=='ConstraintError')throw error;
  const winner=await read('sessions',i.sessionId);
  if(!winner||winner.ownerId!==i.ownerId||winner.encounterId!==i.encounterId)
    throw Error('AUDIO_SESSION_OWNER_MISMATCH');
  if(winner.finalized)throw Error('AUDIO_SESSION_ALREADY_FINALIZED');
  if(winner.mime!==mime)throw Error('AUDIO_SESSION_MIME_MISMATCH');
  await ownerKey(i.ownerId);
  return {sessionId:i.sessionId,existing:true};
 }
 return {sessionId:i.sessionId,existing:false};
}
async function verifyChunk(i,c,seq,mime,key){
 if(!c||c.sessionId!==i.sessionId||c.seq!==seq||c.ownerId!==i.ownerId||c.mime!==mime)
   throw Error('AUDIO_CHUNK_GAP_OR_SCOPE_MISMATCH');
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:c.iv,
   additionalData:aad(i,seq,mime)},key,c.ciphertext);
 if(await digest(bytes)!==c.sha256)throw Error('AUDIO_CHECKPOINT_INTEGRITY_FAILED');
 return bytes;
}
async function append(args){
 const i=scope(args),seq=args.sequence;
 if(!Number.isSafeInteger(seq)||seq<0||seq>7200)throw Error('AUDIO_SEQUENCE_INVALID');
 if(!(args.blob instanceof Blob)||args.blob.size===0||args.blob.size>32*1024*1024)
   throw Error('AUDIO_CHUNK_INVALID');
 const s=await read('sessions',i.sessionId);
 if(!s||s.ownerId!==i.ownerId||s.encounterId!==i.encounterId||s.finalized)
   throw Error('AUDIO_ACTIVE_SESSION_REQUIRED');
 const id=i.sessionId+':'+String(seq).padStart(6,'0');
 const data=await args.blob.arrayBuffer(),hash=await digest(data);
 const existing=await read('chunks',id);
 if(existing){
   if(existing.ownerId===i.ownerId&&existing.sha256===hash){
     await verifyChunk(i,existing,seq,s.mime,await ownerKey(i.ownerId));
     return {sequence:seq,readback:true,duplicate:true};
   }
   throw Error('AUDIO_SEQUENCE_CONFLICT');
 }
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(i,seq,s.mime)},
   await ownerKey(i.ownerId),data);
 await add('chunks',{id,sessionId:i.sessionId,ownerId:i.ownerId,seq,
  mime:s.mime,iv,ciphertext,sha256:hash});
 const saved=await read('chunks',id);
 if(!saved||saved.ownerId!==i.ownerId||saved.sha256!==hash)
   throw Error('AUDIO_CHECKPOINT_READBACK_FAILED');
 await verifyChunk(i,saved,seq,s.mime,await ownerKey(i.ownerId));
 return {sequence:seq,sha256:hash,readback:true};
}
async function getChunks(sessionId){
 const d=await db(),t=d.transaction('chunks','readonly');
 return req(t.objectStore('chunks').index('by_session').getAll(sessionId));
}
async function recover(args){
 const i=scope(args),s=await read('sessions',i.sessionId);
 if(!s||s.ownerId!==i.ownerId||s.encounterId!==i.encounterId)
   throw Error('AUDIO_SESSION_NOT_OWNED');
 const chunks=(await getChunks(i.sessionId)).sort((a,b)=>a.seq-b.seq);
 if(!chunks.length)throw Error('AUDIO_NO_DURABLE_CHUNKS');
 if(s.finalized&&(!Number.isSafeInteger(s.chunkCount)||s.chunkCount!==chunks.length))
   throw Error('AUDIO_FINALIZED_CHUNK_COUNT_MISMATCH');
 const key=await ownerKey(i.ownerId),buffers=[];
 for(let n=0;n<chunks.length;n++){
  buffers.push(await verifyChunk(i,chunks[n],n,s.mime,key));
 }
 return {blob:new Blob(buffers,{type:s.mime}),chunks:chunks.length,
  finalized:s.finalized===true,ownerId:i.ownerId,encounterId:i.encounterId,
  sessionId:i.sessionId};
}
async function chunkBuffers(args){   // V5.15: verified ciphertext->plaintext chunks in order, for chunk-aligned remote backup. Read-only.
 const i=scope(args),s=await read('sessions',i.sessionId);
 if(!s||s.ownerId!==i.ownerId||s.encounterId!==i.encounterId)throw Error('AUDIO_SESSION_NOT_OWNED');
 const chunks=(await getChunks(i.sessionId)).sort((a,b)=>a.seq-b.seq);
 if(!chunks.length)throw Error('AUDIO_NO_DURABLE_CHUNKS');
 const key=await ownerKey(i.ownerId),buffers=[];
 for(let n=0;n<chunks.length;n++)buffers.push(await verifyChunk(i,chunks[n],n,s.mime,key));
 return {buffers,mime:s.mime,finalized:s.finalized===true};
}
async function finalize(args){
 const i=scope(args),expected=args.expectedChunkCount;
 if(!Number.isSafeInteger(expected)||expected<1||expected>7201)throw Error('AUDIO_EXPECTED_CHUNK_COUNT_REQUIRED');
 const s=await read('sessions',i.sessionId);
 if(!s||s.ownerId!==i.ownerId||s.encounterId!==i.encounterId)
   throw Error('AUDIO_SESSION_NOT_OWNED');
 const recovered=await recover(i);
 if(recovered.chunks!==expected)throw Error('AUDIO_EXPECTED_CHUNK_COUNT_MISMATCH');
 if(s.finalized)return {sessionId:i.sessionId,chunks:expected,readback:true,duplicate:true};
 await put('sessions',{...s,finalized:true,finalizedAt:new Date().toISOString(),
  chunkCount:recovered.chunks});
 const saved=await read('sessions',i.sessionId);
 if(!saved?.finalized||saved.chunkCount!==recovered.chunks)
  throw Error('AUDIO_FINALIZATION_READBACK_FAILED');
 return {sessionId:i.sessionId,chunks:recovered.chunks,readback:true};
}
async function listOwned(ownerId){
 valid(ownerId,'OWNER');
 const d=await db(),t=d.transaction('sessions','readonly');
 const rows=await req(t.objectStore('sessions').index('by_owner').getAll(ownerId));
 return rows.map(x=>({encounterId:x.encounterId,sessionId:x.sessionId,
  createdAt:x.createdAt,finalized:x.finalized,chunkCount:x.chunkCount||null}))
  .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
}
/* V5.23 — storage health and retention.
 * RETENTION POLICY (explicit, no silent deletion): nothing is ever deleted automatically. A session may be purged only by purge(), only for its owner, only when it is FINALIZED
 * (so a half-recorded audio is never discarded) and only with a stated reason: 'remote_verified' (the backup queue reported byte-for-byte readback) or 'physician_confirmed'.
 * The owner key is never deleted here (other sessions of that owner still need it). */
async function requestPersistence(){try{return(await navigator.storage?.persist?.())===true}catch{return false}}
async function usage(){
 let e=null,p=null;
 try{e=await navigator.storage?.estimate?.()}catch{}
 try{p=await navigator.storage?.persisted?.()}catch{}
 const quota=Number.isFinite(e?.quota)?e.quota:null,used=Number.isFinite(e?.usage)?e.usage:null;
 return{quota,usage:used,ratio:quota&&used!==null?used/quota:null,persisted:typeof p==='boolean'?p:null};
}
async function purge(args){
 const i=scope(args);
 if(!['remote_verified','physician_confirmed'].includes(args.reason))throw Error('AUDIO_PURGE_REASON_REQUIRED');
 const s=await read('sessions',i.sessionId);
 if(!s||s.ownerId!==i.ownerId||s.encounterId!==i.encounterId)throw Error('AUDIO_SESSION_NOT_OWNED');
 if(!s.finalized)throw Error('AUDIO_PURGE_REFUSED_NOT_FINALIZED');
 const d=await db(),t=d.transaction(['chunks','sessions'],'readwrite'),done=txDone(t);
 const idx=t.objectStore('chunks').index('by_session');
 const keys=await req(idx.getAllKeys(i.sessionId));
 for(const k of keys)t.objectStore('chunks').delete(k);
 t.objectStore('sessions').delete(i.sessionId);
 await done;
 return{sessionId:i.sessionId,purgedChunks:keys.length,reason:args.reason};
}
/* S9.1 — minimal ADDITIVE record API on the SAME per-owner vault key (no second key store). Used by the local capture queue so clinical text is never persisted in plaintext.
 * AAD = 'nexa-record-v1'|ownerId|queue|recordId|seq: a record moved to another owner, queue, id or seq fails authentication. The key stays non-extractable; nothing here exports it.
 * encryptRecord creates the owner key if missing (same as begin()); decryptRecord never creates one (AUDIO_KEY_MISSING). Key custody caveats are those of the vault (see header). */
const QUEUE_NAME=/^[a-z0-9._-]{1,48}$/;
const FALLBACK_QUEUE='session-fallback-v370';
let fallbackSessionRevision;
function bindFallbackSession(readRevision){
 if(fallbackSessionRevision||typeof readRevision!=='function')throw Error('FALLBACK_SESSION_ALREADY_BOUND');
 fallbackSessionRevision=readRevision;
}
async function requireFallbackSession(ownerId,expected){
 const revision=await fallbackSessionRevision?.(ownerId);
 if(!Number.isSafeInteger(revision)||(expected!==undefined&&revision!==expected))
   throw Error('FALLBACK_SESSION_NOT_ACTIVE');
 return revision;
}
const recAad=(ownerId,queue,recordId,seq)=>{
 valid(ownerId,'OWNER');
 if(typeof queue!=='string'||!QUEUE_NAME.test(queue))throw Error('RECORD_QUEUE_INVALID');
 if(typeof recordId!=='string'||!recordId||recordId.length>100||recordId.includes('|'))throw Error('RECORD_ID_INVALID');
 if(!Number.isSafeInteger(seq)||seq<0)throw Error('RECORD_SEQ_INVALID');
 return new TextEncoder().encode(['nexa-record-v1',ownerId,queue,recordId,String(seq)].join('|'));
};
async function encryptRecord({ownerId,queue,recordId,seq,plaintext}){
 const additionalData=recAad(ownerId,queue,recordId,seq);
 const revision=queue===FALLBACK_QUEUE?await requireFallbackSession(ownerId):undefined;
 const data=typeof plaintext==='string'?new TextEncoder().encode(plaintext):new Uint8Array(plaintext);
 const key=await ownerKey(ownerId,{create:true}),iv=crypto.getRandomValues(new Uint8Array(12));
 const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,data);
 if(queue===FALLBACK_QUEUE)await requireFallbackSession(ownerId,revision);
 return{v:1,iv,ct:new Uint8Array(ct)};
}
async function decryptRecord({ownerId,queue,recordId,seq,iv,ct}){
 const additionalData=recAad(ownerId,queue,recordId,seq);
 if(!iv||!ct)throw Error('RECORD_CIPHERTEXT_MISSING');
 const revision=queue===FALLBACK_QUEUE?await requireFallbackSession(ownerId):undefined;
 const key=await ownerKey(ownerId);
 const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData},key,ct);
 if(queue===FALLBACK_QUEUE)await requireFallbackSession(ownerId,revision);
 return new Uint8Array(plaintext);
}
window.nexaAudioCheckpointP0=Object.freeze({encryptRecord,decryptRecord,bindFallbackSession,begin,append,recover,finalize,listOwned,chunkBuffers,usage,requestPersistence,purge,
  mode:'encrypted_indexeddb_local_only',remoteBackupConfirmed:false,
  clinicalReleaseVerified:false});
})();
