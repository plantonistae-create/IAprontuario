/* NEXA S9.3 — local at-rest sealing helper for the legacy clinical stores (autosave, conflict archive, session snapshot).
 * A THIN adapter over the existing per-owner vault key (nexa-audio-checkpoint-p0.js encryptRecord/decryptRecord, AES-GCM, non-extractable, AAD = owner|queue|record id|seq).
 * It creates NO key, stores NO key, sends NOTHING and never touches audio or the pilot. Flag: APP_CONFIG.localAtRestEncryption === true.
 * Every seal() is verified by an immediate decrypt before the caller may persist the ciphertext (encrypt -> verify -> persist). open() never creates a key.
 * Error codes (err.code): LOCAL_AT_REST_UNAVAILABLE (vault module/crypto absent), LOCAL_SEAL_FAILED, LOCAL_SEAL_VERIFY_FAILED, LOCAL_KEY_MISSING, LOCAL_DECRYPT_FAILED.
 * Docs: docs/NEXA_S93_AUTOSAVE_ENCRYPTION.md */
(()=>{
'use strict';
if(window.nexaLocalSealS93)return;
const te=new TextEncoder(),td=new TextDecoder();
const err=(code,cause)=>Object.assign(new Error(code),{code,cause:cause?String(cause.name&&cause.name!=='Error'?cause.name:cause.message||cause):undefined});
const config=()=>{try{return window.nexaClinicalRuntime18121?.appConfig||{}}catch{return{}}};
/* Effective switch = flag AND the vault pilot is active for the signed-in owner (index.html defines window.nexaLocalAtRestActive; absent only in offline unit tests, where the flag alone decides).
 * Non-pilot users keep the exact previous flow: nothing here creates a key or a database until this is true. */
const enabled=ownerId=>{if(config().localAtRestEncryption!==true)return false;try{return typeof window.nexaLocalAtRestActive==='function'?window.nexaLocalAtRestActive(ownerId)===true:true}catch{return false}};
/* READ-ONLY existence check (never creates a database): lets records sealed while the pilot was active stay readable after it was switched off. */
const present=new Set();
async function dbPresent(name){if(present.has(name))return true;let ok=false;try{const l=typeof indexedDB.databases==='function'?await indexedDB.databases():[];ok=!!l&&l.some(d=>d&&d.name===name)}catch{ok=false}if(ok)present.add(name);return ok}
const vault=()=>{const v=window.nexaAudioCheckpointP0;if(!v||typeof v.encryptRecord!=='function'||typeof v.decryptRecord!=='function'||!globalThis.crypto?.subtle)throw err('LOCAL_AT_REST_UNAVAILABLE');return v};
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v);
const sha256=async t=>hex(await crypto.subtle.digest('SHA-256',te.encode(t)));
const b64=u=>{let s='';const a=new Uint8Array(u);for(let i=0;i<a.length;i+=0x8000)s+=String.fromCharCode.apply(null,a.subarray(i,i+0x8000));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function seal({ownerId,queue,recordId,seq,value}){
 const v=vault(),text=JSON.stringify(value);
 let c;try{c=await v.encryptRecord({ownerId,queue,recordId,seq,plaintext:text})}catch(e){throw err('LOCAL_SEAL_FAILED',e)}
 let back;try{back=await v.decryptRecord({ownerId,queue,recordId,seq,iv:c.iv,ct:c.ct})}catch(e){throw err('LOCAL_SEAL_VERIFY_FAILED',e)}
 if(td.decode(back)!==text)throw err('LOCAL_SEAL_VERIFY_FAILED');
 return{iv:c.iv,ct:c.ct};
}
async function open({ownerId,queue,recordId,seq,iv,ct}){
 const v=vault();let bytes;
 try{bytes=await v.decryptRecord({ownerId,queue,recordId,seq,iv,ct})}catch(e){throw err(String(e&&e.message)==='AUDIO_KEY_MISSING'?'LOCAL_KEY_MISSING':'LOCAL_DECRYPT_FAILED',e)}
 try{return JSON.parse(td.decode(bytes))}catch(e){throw err('LOCAL_DECRYPT_FAILED',e)}
}
/* JSON-safe envelope for localStorage (base64). */
async function sealJson(a){const c=await seal(a);return{v:1,iv:b64(c.iv),ct:b64(c.ct)}}
async function openJson(a,env){if(!env||typeof env.iv!=='string'||typeof env.ct!=='string')throw err('LOCAL_DECRYPT_FAILED');return open({...a,iv:unb64(env.iv),ct:unb64(env.ct)})}
/* ---- generic sealed keyed store (used by the audit outbox): legacy plaintext DB untouched, sealed rows in a NEW database, same rules as the autosave store ---- */
function openAux(name,storeName,keyPath,indexes){return new Promise((resolve,reject)=>{
 const req=indexedDB.open(name,1);
 req.onupgradeneeded=()=>{present.add(name);const db=req.result;if(!db.objectStoreNames.contains(storeName)){const s=db.createObjectStore(storeName,{keyPath});for(const i of indexes)s.createIndex(i,i,{unique:false})}};
 req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{try{db.close()}catch{}};resolve(db)};
 req.onerror=()=>reject(req.error||err('LOCAL_IDB_OPEN_FAILED'));req.onblocked=()=>reject(err('LOCAL_IDB_BLOCKED'));
})}
async function auxTx(open,storeName,mode,fn){
 const db=await open();
 return new Promise((resolve,reject)=>{
  let out;const tx=db.transaction(storeName,mode);
  try{out=fn(tx.objectStore(storeName))}catch(e){try{tx.abort()}catch{}db.close();reject(e);return}
  tx.oncomplete=()=>{db.close();resolve(out&&typeof out==='object'&&'result' in out?out.result:out)};
  tx.onabort=()=>{db.close();reject(tx.error||err('LOCAL_IDB_ABORT'))};tx.onerror=()=>{};
 });
}
/* cfg: {encDb, store, keyPath, queue, owner:()=>id, clear:(item)=>clear metadata (no clinical text), legacyOpen:()=>Promise<IDBDatabase>, legacyStore}
 * get/put/all are drop-in for the legacy ones. Other owners' rows are opaque stubs; unreadable rows throw (get/put) or are skipped and flagged (all); nothing is deleted except by purgeLegacy({confirm:true}). */
function sealedStore(cfg){
 const kp=cfg.keyPath,Q=cfg.queue,unreadable=new Map(),done=new Set(),idOf=r=>String(r?.[kp]||''),enc=()=>openAux(cfg.encDb,cfg.store,kp,['owner_user_id']);
 const clearOf=r=>({[kp]:idOf(r),owner_user_id:String(r?.owner_user_id||''),...(cfg.clear?cfg.clear(r):{})});
 const norm=x=>JSON.parse(JSON.stringify(x));
 const legacy=(mode,fn)=>auxTx(cfg.legacyOpen,cfg.legacyStore,mode,fn);
 async function sealRow(item,migrated){const id=idOf(item),o=String(item.owner_user_id||'');if(!id||!o)throw err('LOCAL_RECORD_INVALID');const x=await seal({ownerId:o,queue:Q,recordId:id,seq:0,value:norm(item)});return{...clearOf(item),enc_v:1,iv:x.iv,ct:x.ct,...(migrated?{migrated_from_legacy:1}:{})}}
 async function openRow(row){const rec=await open({ownerId:row.owner_user_id,queue:Q,recordId:idOf(row),seq:0,iv:row.iv,ct:row.ct});if(!rec||idOf(rec)!==idOf(row)||String(rec.owner_user_id)!==row.owner_user_id)throw err('LOCAL_RECORD_TAMPERED');return rec}
 const raw=id=>auxTx(enc,cfg.store,'readonly',s=>s.get(id));
 const stub=r=>({...clearOf(r),hidden_other_owner:true});
 const bad=(id,e)=>{unreadable.set(id,String(e?.code||'DECRYPT_FAILED'));try{window.dispatchEvent(new CustomEvent('nexa:local-record-unreadable',{detail:{queue:Q,id,code:unreadable.get(id)}}))}catch{}};
 const same=async(a,b)=>(await sha256(stable(norm(a))))===(await sha256(stable(norm(b))));
 async function migrateOne(l){
  const o=cfg.owner(),id=idOf(l);if(!o||!id||l.owner_user_id!==o)return'skipped';
  if(await raw(id))return'exists';
  const row=await sealRow(l,true);
  try{await auxTx(enc,cfg.store,'readwrite',s=>s.add(row))}catch(e){if(e&&e.name==='ConstraintError')return'exists';throw e}
  let ok=false;try{const back=await raw(id);ok=!!back&&back.migrated_from_legacy===1&&await same(await openRow(back),l)}catch{ok=false}
  if(!ok){try{await auxTx(enc,cfg.store,'readwrite',s=>{const q=s.get(id);q.onsuccess=()=>{if(q.result&&q.result.migrated_from_legacy===1)s.delete(id)};return q})}catch{}throw err('MIGRATION_VERIFY_FAILED')}   // only OUR unverifiable copy; the legacy row is never touched
  return'migrated';
 }
 async function migrate(force){const o=cfg.owner();if(!o)return{migrated:0,exists:0,failed:0};if(!force&&done.has(o))return{migrated:0,exists:0,failed:0,cached:true};
  const res={migrated:0,exists:0,failed:0};for(const l of await legacy('readonly',s=>s.getAll())||[]){if(l.owner_user_id!==o)continue;try{const r=await migrateOne(l);if(r==='migrated')res.migrated++;else if(r==='exists')res.exists++}catch{res.failed++}}
  if(!res.failed)done.add(o);return res}
 return{
  async get(id){const o=cfg.owner(),row=await raw(id);
   if(row){if(!o||row.owner_user_id!==o)return stub(row);try{const r=await openRow(row);unreadable.delete(id);return r}catch(e){bad(id,e);throw err('LOCAL_RECORD_UNREADABLE',e)}}
   const l=await legacy('readonly',s=>s.get(id));if(!l)return null;if(!o||l.owner_user_id!==o)return stub(l);try{await migrateOne(l)}catch{}return l},
  async put(item){const id=idOf(item),ex=await raw(id);
   if(ex){if(ex.owner_user_id!==String(item.owner_user_id||''))throw err('LOCAL_OWNER_MISMATCH');try{await openRow(ex)}catch(e){bad(id,e);throw err('LOCAL_RECORD_UNREADABLE',e)}}   // never overwrite what cannot be read back
   const row=await sealRow(item);await auxTx(enc,cfg.store,'readwrite',s=>s.put(row));return norm(item)},
  async all(){const o=cfg.owner();if(!o)return[];if(enabled(o))await migrate().catch(()=>{});const out=[],seen=new Set();
   for(const r of (await auxTx(enc,cfg.store,'readonly',s=>s.getAll())||[])){if(r.owner_user_id!==o)continue;seen.add(idOf(r));try{out.push(await openRow(r));unreadable.delete(idOf(r))}catch(e){bad(idOf(r),e)}}
   for(const l of await legacy('readonly',s=>s.getAll())||[])if(l.owner_user_id===o&&!seen.has(idOf(l)))out.push(l);return out},
  present:()=>dbPresent(cfg.encDb),hasRow:id=>raw(id),
  migrate:()=>migrate(true),
  async purgeLegacy(opts){if(!opts||opts.confirm!==true)throw err('PURGE_CONFIRM_REQUIRED');const o=cfg.owner();if(!o)throw err('PURGE_OWNER_REQUIRED');const res={deleted:0,kept:0},del=[];
   for(const l of await legacy('readonly',s=>s.getAll())||[]){if(l.owner_user_id!==o)continue;let safe=false;try{const row=await raw(idOf(l));if(row&&row.owner_user_id===o)safe=await same(await openRow(row),l)}catch{safe=false}if(safe)del.push(idOf(l));else res.kept++}
   if(del.length){await legacy('readwrite',s=>{for(const id of del)s.delete(id)});res.deleted=del.length}return res},
  integrity:()=>({unreadable:[...unreadable.keys()]}),release:()=>{unreadable.clear();done.clear()}
 };
}
window.nexaLocalSealS93=Object.freeze({version:1,enabled,dbPresent,seal,open,sealJson,openJson,stable,sha256,openAux,auxTx,sealedStore});
})();
