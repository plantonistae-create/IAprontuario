/* NEXA S9.5 — controlled treatment of LEGACY PLAINTEXT clinical records (admin/physician tool; NOT loaded by the app, NOT in any allowlist; paste or inject it on purpose).
 * Order is fixed and non-negotiable: (1) copy every legacy row into its sealed store (the modules' own copy-only migration), (2) read the sealed copy BACK and compare, (3) only then, and only when
 * the caller passes {confirm:true, acknowledge:'APAGAR-LEGADO-EM-CLARO'}, ask each module to delete the legacy rows whose sealed copy re-verifies right now (the modules re-check; this tool never deletes anything itself).
 * Without confirm the call is a READ-ONLY dry run. Report = counts and store names only (never clinical text). Works only for the signed-in owner and only while the vault pilot / at-rest sealing is active
 * (otherwise there is nothing sealed to verify against, so nothing may be deleted). Stores: autosave + conflict archive (IndexedDB), audit outbox, capture queue, history mirror + audit queue (localStorage). */
(()=>{
'use strict';
if(window.nexaLegacyPlaintextS95)return;
const ACK='APAGAR-LEGADO-EM-CLARO';
const owner=()=>{try{return String(window.nexaClinicalRuntime18121?.getProfile?.()?.id||window.currentProf?.id||'')}catch{return''}};
const active=o=>{try{return window.nexaLocalAtRestActive?.(o)===true}catch{return false}};
const safe=async(name,fn)=>{try{return{store:name,ok:true,result:await fn()}}catch(e){return{store:name,ok:false,error:String(e?.code||e?.message||e)}}};
async function legacyPresence(o){
 const out={};
 try{const l=(await indexedDB.databases()).map(d=>d.name);out.autosave_legacy_db=l.includes('nexa-encounter-autosave-v18101');out.archive_legacy_db=l.includes('nexa-encounter-conflict-archive-v1')}catch{out.idb='unknown'}
 try{out.history_ls=localStorage.getItem('nexa-v1897-history-'+o)!==null;out.auditqueue_ls=localStorage.getItem('nexa-v1897-auditqueue-'+o)!==null}catch{out.ls='unknown'}
 return out;
}
async function run(opts={}){
 const o=owner();if(!o)return{ok:false,reason:'NO_SIGNED_IN_OWNER'};
 if(!active(o))return{ok:false,reason:'AT_REST_SEALING_NOT_ACTIVE',note:'nothing is sealed, so nothing can be verified or deleted'};
 const doPurge=opts.confirm===true&&opts.acknowledge===ACK;
 const report={ok:true,mode:doPurge?'PURGE_AFTER_VERIFIED_READBACK':'DRY_RUN',owner_prefix:o.slice(0,8),before:await legacyPresence(o),migrate:[],purge:[]};
 const A=window.nexaEncounterAutosave18101,O=window.nexaAuditOutbox18919,C=window.nexaCaptureV516,H=window.nexaHistoryStoreS94;
 // (1) copy-only migration + (2) readback happens inside each module (encrypt -> decrypt -> compare) before anything is marked
 if(A?.migrateLegacy)report.migrate.push(await safe('autosave+archive',()=>A.migrateLegacy()));
 if(O?.migrateLegacy)report.migrate.push(await safe('audit_outbox',()=>O.migrateLegacy()));
 if(H?.hydrate){report.migrate.push(await safe('history_ls',()=>H.hydrate('history')));report.migrate.push(await safe('auditqueue_ls',()=>H.hydrate('auditqueue')))}
 if(!doPurge){report.next='Re-run with {confirm:true, acknowledge:"'+ACK+'"} to delete ONLY legacy rows whose sealed copy re-verifies now.';return report}
 if(A?.purgeLegacyPlaintext)report.purge.push(await safe('autosave+archive',()=>A.purgeLegacyPlaintext({confirm:true})));
 if(O?.purgeLegacyPlaintext)report.purge.push(await safe('audit_outbox',()=>O.purgeLegacyPlaintext({confirm:true})));
 if(C?.purgeLegacyPlaintext)report.purge.push(await safe('capture_queue',()=>C.purgeLegacyPlaintext({confirm:true})));
 if(H?.purgeLegacyPlaintext)report.purge.push(await safe('history_ls+auditqueue_ls',()=>H.purgeLegacyPlaintext({confirm:true})));
 report.after=await legacyPresence(o);return report;
}
window.nexaLegacyPlaintextS95=Object.freeze({run,ACK});
})();
