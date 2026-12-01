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
const enabled=()=>config().localAtRestEncryption===true;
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
window.nexaLocalSealS93=Object.freeze({version:1,enabled,seal,open,sealJson,openJson,stable,sha256});
})();
