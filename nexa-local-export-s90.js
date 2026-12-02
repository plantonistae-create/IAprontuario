/* NEXA S9.0 (LOCAL, NOT DEPLOYED) — physician-initiated ENCRYPTED export of ONE owner's locally preserved consultations (+ audio held by the local vault).
 * No network, no auto-run, no training use. Nothing is deleted or altered. The package is encrypted to an OWNER RECOVERY PUBLIC KEY (ECDH P-256 + HKDF + AES-256-GCM, ephemeral key per
 * export; the private key stays offline with the physician) or, as a fallback, to a passphrase (PBKDF2-SHA256 >= 600000 + AES-256-GCM). The key is never stored on the device.
 * File = 'NXEXP1\0\0' | u32be headerLen | header JSON | segments. Segment 0 = {manifest, records}; segment 1..n = one audio chunk each (iv|ct|tag). Every segment is AES-GCM with
 * AAD = sha256(header bytes)|index, so ANY altered/truncated/reordered byte is rejected. Verified independently by scripts/nexa-export-tool.mjs (docs/NEXA_S90_LOCAL_EXPORT.md).
 * Incomplete data is stated explicitly (status missing/partial + manifest.incomplete); nothing is invented. A file existing is NOT a backup: the Node verifier + independent import is the criterion. */
(()=>{
'use strict';
if(window.nexaLocalExportS90)return;
const EXPORTER_VERSION='nexa-local-export-s90/1',MAGIC=new Uint8Array([78,88,69,88,80,49,0,0]),MIN_PBKDF2=600000,PUB_PREFIX='nexapub1-';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const te=new TextEncoder(),sub=()=>crypto.subtle;
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const sha=async b=>hex(await sub().digest('SHA-256',typeof b==='string'?te.encode(b):b));
const b64=u8=>{let s='';const a=new Uint8Array(u8);for(let i=0;i<a.length;i+=0x8000)s+=String.fromCharCode.apply(null,a.subarray(i,i+0x8000));return btoa(s)};
const unb64=s=>Uint8Array.from(atob(String(s).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return'['+v.map(canonical).join(',')+']';
  return'{'+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}'}
const jclone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const err=c=>Object.assign(new Error(c),{code:c});
const cat=parts=>{let n=0;for(const p of parts)n+=p.length;const o=new Uint8Array(n);let k=0;for(const p of parts){o.set(p,k);k+=p.length}return o};
const runtimeProfile=()=>{try{return window.nexaClinicalRuntime18121?.getProfile?.()||null}catch{return null}};
const activeOwner=()=>String(runtimeProfile()?.id||'').toLowerCase();
const builtFor=new WeakMap();
const appConfig=()=>{try{return window.nexaClinicalRuntime18121?.appConfig||{}}catch{return{}}};

/* ---------- key handling ---------- */
function parseRecipient(s){
  const t=String(s||'').trim();if(!t.startsWith(PUB_PREFIX))throw err('EXPORT_RECIPIENT_KEY_INVALID');
  let spki;try{spki=unb64(t.slice(PUB_PREFIX.length))}catch{throw err('EXPORT_RECIPIENT_KEY_INVALID')}
  if(spki.length<80||spki.length>100)throw err('EXPORT_RECIPIENT_KEY_INVALID');return spki;
}
async function deriveEcies(recipientStr){
  const spki=parseRecipient(recipientStr);let pub;
  try{pub=await sub().importKey('spki',spki,{name:'ECDH',namedCurve:'P-256'},false,[])}catch{throw err('EXPORT_RECIPIENT_KEY_INVALID')}
  const fp=(await sha(spki)).slice(0,32),eph=await sub().generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);
  const bits=await sub().deriveBits({name:'ECDH',public:pub},eph.privateKey,256),salt=crypto.getRandomValues(new Uint8Array(32));
  const ikm=await sub().importKey('raw',bits,'HKDF',false,['deriveKey']);
  const key=await sub().deriveKey({name:'HKDF',hash:'SHA-256',salt,info:te.encode('nexa-export-v1|aes-256-gcm|'+fp)},ikm,{name:'AES-GCM',length:256},false,['encrypt']);
  const ephPub=new Uint8Array(await sub().exportKey('raw',eph.publicKey));
  return{key,hdr:{mode:'ecies-p256',recipient_fingerprint:fp,eph_pub:b64(ephPub),salt:b64(salt)}};
}
async function derivePassphrase(pass){
  if(typeof pass!=='string'||pass.length<12)throw err('EXPORT_PASSPHRASE_TOO_SHORT');
  const salt=crypto.getRandomValues(new Uint8Array(16)),base=await sub().importKey('raw',te.encode(pass.normalize('NFKC')),'PBKDF2',false,['deriveKey']);
  const key=await sub().deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:MIN_PBKDF2},base,{name:'AES-GCM',length:256},false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12)),kc=new Uint8Array(await sub().encrypt({name:'AES-GCM',iv,additionalData:te.encode('nexa-export-keycheck')},key,te.encode('nexa-export-keycheck-v1')));
  return{key,hdr:{mode:'passphrase-pbkdf2',kdf:{name:'PBKDF2-SHA256',iterations:MIN_PBKDF2,salt:b64(salt)},keycheck:b64(cat([iv,kc]))}};
}

/* ---------- local sources (read-only) ---------- */
async function readConflictArchive(ownerId){try{const a=window.nexaEncounterAutosave18101;if(typeof a?.archiveRows==="function"){const r=await a.archiveRows(ownerId);return{available:r.unreadable===0,rows:r.rows}}return{available:true,rows:await rawArchive(ownerId)}}catch{return{available:false,rows:[]}}}   // S9.3: encrypted snapshots are decrypted by the autosave module (own owner only); unreadable ones make the section report unavailable instead of silently omitting them
const rawArchive=ownerId=>new Promise((ok,bad)=>{const r=indexedDB.open('nexa-encounter-conflict-archive-v1',1);
  r.onupgradeneeded=()=>{r.transaction.abort()};r.onerror=()=>ok([]);
  r.onsuccess=()=>{const d=r.result;if(!d.objectStoreNames.contains('snapshots')){d.close();ok([]);return}
    const q=d.transaction('snapshots','readonly').objectStore('snapshots').getAll();q.onsuccess=()=>{d.close();ok((q.result||[]).filter(x=>x.owner_user_id===ownerId))};q.onerror=()=>{d.close();bad(q.error)}}});
const KEYMAP=[['hda','hda'],['antecedentes','antecedentes'],['comorbidades','comorbidades'],['medicacoes','medicacoes'],['alergias','alergias'],['exame_fisico','exame_fisico'],['avaliacao','hipotese_diagnostica'],['conduta','conduta']];
const sec=(status,reason,extra)=>({status,...(reason?{reason}:{}),...(extra||{})});

function buildRecord({ownerId,encId,row,events,eventsAvailable,archive,audio,includeAudio}){
  const pm=row?.processing_meta&&typeof row.processing_meta==='object'?row.processing_meta:{},fields=row?jclone(row.fields||{}):null;
  const byKind=k=>events.filter(e=>e.kind===k).map(e=>({kind:e.kind,queued_at:e.queuedAt,payload:e.payload}));
  const fin=byKind('transcript_final'),prov=byKind('transcript_provisional'),corr=byKind('transcript_corrected');
  const finP=fin.length?fin[fin.length-1].payload:null,corrP=corr.length?corr[corr.length-1].payload:null;
  const orig=pm.originalNexaFields&&typeof pm.originalNexaFields==='object'?jclone(pm.originalNexaFields):null;
  const radarSnap=pm.encounter_autosave?.radar&&typeof pm.encounter_autosave.radar==='object'&&Object.keys(pm.encounter_autosave.radar).length?jclone(pm.encounter_autosave.radar):null;
  const radarEv=byKind('radar'),edits=byKind('physician_edit');const reviews=edits.filter(e=>e.payload&&e.payload.physician_review===true);
  const changed=orig&&fields?Object.keys({...orig,...fields}).filter(k=>!k.startsWith('_')&&canonical(orig[k]??'')!==canonical(fields[k]??'')).sort():null;
  const rec={
    schema:'nexa-export-record-v1',encounter_id:encId,owner_id:ownerId,
    local_record:row?'present':'missing',
    timestamps:row?{created_at:row.created_at||null,last_client_saved_at:row.last_client_saved_at||null,consent_recorded_at:row.consent_recorded_at||null,audit_ready_at:row.audit_ready_at||null,server_updated_at:row.server_updated_at||null,vault_sessions:audio.map(a=>({session_id:a.session_id,created_at:a.created_at,finalized_at:a.finalized_at||null}))}:{vault_sessions:audio.map(a=>({session_id:a.session_id,created_at:a.created_at}))},
    encounter_state:row?.encounter_state??null,sync_state:row?.sync_state??null,
    transcript:{
      original:finP?sec('present',null,{text:finP.text,text_digest:finP.text_digest||null,source:finP.source||null,queued_at:fin[fin.length-1].queued_at}):sec('missing',eventsAvailable?(prov.length?'final_transcript_not_captured_only_provisional_live_transcript_exists':'final_transcript_not_captured'):'capture_queue_unavailable'),
      provisional:prov.length?sec('present',null,{snapshots:prov}):sec('missing',eventsAvailable?'no_provisional_snapshot':'capture_queue_unavailable'),
      revised:corrP?sec('present',null,{versions:corr,latest_text:corrP.text}):sec(eventsAvailable?'none_recorded':'missing',eventsAvailable?'physician_registered_no_correction':'capture_queue_unavailable'),
    },
    structured_fields:row?{status:'present',...Object.fromEntries(KEYMAP.map(([out,src])=>[out,fields[src]??null])),fields_all:fields,fields_sha256:null}:sec('missing','no_local_encounter_record'),
    ai_output_original:orig?sec('present',null,{fields:orig,note:'Snapshot taken when the structured output was filled in; it can contain the physician\'s earlier manual input merged by the app.'}):sec('missing',row?'processing_meta_has_no_originalNexaFields':'no_local_encounter_record'),
    physician_correction:orig&&fields?sec('present',null,{changed_keys:changed,compared:'ai_output_original vs structured_fields.fields_all'}):sec('missing','needs_both_ai_output_original_and_local_record'),
    final_reviewed:row&&reviews.length?sec('attested_by_physician_action',null,{explicit_action:'salvar_revisao',review_count:reviews.length,latest_reviewed_at:reviews[reviews.length-1].payload.reviewed_at||null,reviews:reviews.map(r=>({reviewed_at:r.payload.reviewed_at||null,fields_digest:r.payload.fields_digest||null,queued_at:r.queued_at})),fields_sha256:null,note:'Recorded ONLY when the physician pressed "Salvar revisão". fields_sha256 = fields saved at export time (may be newer than the last review: compare with reviews[].fields).'}):row?sec('present_unattested',null,{fields_sha256:null,note:'Current saved fields at export time. No explicit physician sign-off flag exists in local storage.'}):sec('missing','no_local_encounter_record'),
    radar:{
      snapshot:radarSnap?sec('present',null,{state:radarSnap}):sec('missing',row?'no_radar_snapshot_in_local_record':'no_local_encounter_record'),
      events:radarEv.length?sec('present',null,{events:radarEv}):sec(eventsAvailable?'none_recorded':'missing',eventsAvailable?'no_radar_events_in_capture_queue':'capture_queue_unavailable'),
    },
    provenance:{app_version:pm.appVersion||appConfig().appVersion||null,provider:pm.provider??null,model:pm.model??null,model_version:'unreported',pipeline_version:pm.pipelineVersion??null,stages:jclone(pm.stages)??null,
      vault_timeslice_ms:appConfig().vaultTimesliceMs??null,recorder_mime:[...new Set(audio.map(a=>a.mime).filter(Boolean))],processing_duration_ms:pm.processing_duration_ms??null,
      medication_review:jclone(pm.medication_review)??null,speaker_attribution:jclone(pm.speaker_attribution)??null,processing_meta_sha256:row?null:null,exporter:EXPORTER_VERSION,provenance_events:byKind('provenance')},
    authorization:{purpose:'assistential_preservation',consent_recorded_at:row?.consent_recorded_at||null,server_grants:{status:'not_local',reason:'assistance_authority_grants_are_held_server_side'},audio_refs:byKind('audio_ref'),
      trainingAuthorized:false,external_ai_authorized:false},
    change_history:{local_revision:row?.local_revision??null,sync_version:row?.sync_version??null,
      depth_note:'The local store keeps only the latest revision. Earlier versions exist only as physician_edit capture events or conflict-archive snapshots.',
      physician_edit_events:edits.length?sec('present',null,{events:edits}):sec(eventsAvailable?'none_recorded':'missing',eventsAvailable?'no_physician_edit_events':'capture_queue_unavailable'),
      conflict_archive:archive.available?sec(archive.rows.length?'present':'none_recorded',null,{snapshots:archive.rows.filter(x=>x.encounter_id===encId).map(x=>jclone(x))}):sec('missing','conflict_archive_unreadable')},
    audio:{requested:includeAudio,sessions:null},
    trainingAuthorized:false,
    trainingEligibility:{status:'not_assessed',assessed_by:null,basis:null},
  };
  if(row){rec.structured_fields.fields_sha256=null;}
  return rec;
}

/* ---------- build ---------- */
async function build(o={}){
  const ownerId=String(o.ownerId||'').toLowerCase();if(!UUID.test(ownerId))throw err('EXPORT_OWNER_INVALID');
  if(activeOwner()!==ownerId)throw err('EXPORT_OWNER_NOT_SIGNED_IN');   // never export anyone but the signed-in owner
  const hasKey=!!(o.recipientPublicKey&&String(o.recipientPublicKey).trim()),hasPass=typeof o.passphrase==='string'&&o.passphrase.length>0;
  if(hasKey===hasPass)throw err('EXPORT_EXACTLY_ONE_KEY_MODE_REQUIRED');
  const includeAudio=o.includeAudio===true,now=o.now instanceof Date?o.now:new Date(),want=Array.isArray(o.encounterIds)?new Set(o.encounterIds.map(x=>String(x).toLowerCase())):null;
  const auto=window.nexaEncounterAutosave18101,vault=window.nexaAudioCheckpointP0,cap=window.nexaCaptureV516;
  if(!auto?.all)throw err('EXPORT_LOCAL_STORE_UNAVAILABLE');
  const k=hasKey?await deriveEcies(o.recipientPublicKey):await derivePassphrase(o.passphrase);   // key problems fail BEFORE any data is read
  const rows=new Map();for(const r of await auto.all())if(r&&r.owner_user_id===ownerId&&UUID.test(String(r.encounter_id)))rows.set(String(r.encounter_id).toLowerCase(),r);
  let events=[],eventsAvailable=false;try{if(typeof cap?.events==='function'){events=(await cap.events(ownerId)).filter(e=>e.ownerId===ownerId);eventsAvailable=true}}catch{}
  const sessions=[];let vaultAvailable=false;try{if(vault?.listOwned){sessions.push(...await vault.listOwned(ownerId));vaultAvailable=true}}catch{}
  const archive=await readConflictArchive(ownerId);
  const ids=new Set([...rows.keys(),...sessions.map(s=>String(s.encounterId).toLowerCase()),...events.map(e=>e.encounterId)]);
  const meaningful=r=>Object.values(r?.fields||{}).some(v=>typeof v==='string'&&v.trim());
  const chunkItems=[],records=[],incomplete=[],auditAudio=[];let audioChunksTotal=0;
  for(const encId of [...ids].sort()){
    if(want&&!want.has(encId))continue;
    const row=rows.get(encId)||null,evs=events.filter(e=>e.encounterId===encId),ss=sessions.filter(s=>String(s.encounterId).toLowerCase()===encId).sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt))||String(a.sessionId).localeCompare(String(b.sessionId)));
    if(!row&&!ss.length&&!evs.length)continue;if(row&&!meaningful(row)&&!ss.length&&!evs.some(e=>e.kind.startsWith('transcript_')))continue;   // a blank placeholder draft is not a consultation
    const audio=[];
    for(const s of ss){
      const a={session_id:s.sessionId,created_at:s.createdAt,finalized:s.finalized===true,expected_chunks:s.finalized?s.chunkCount:null,mime:null,status:'missing',reason:null,chunks:[]};
      if(!includeAudio){a.status='not_requested';a.reason='physician_excluded_audio'}
      else{
        try{
          const cb=await vault.chunkBuffers({ownerId,encounterId:s.encounterId,sessionId:s.sessionId});a.mime=cb.mime;
          for(let i=0;i<cb.buffers.length;i++){const u8=new Uint8Array(cb.buffers[i]);a.chunks.push({seq:i,size:u8.length,sha256:await sha(u8)});chunkItems.push({ref:'audio:'+s.sessionId+':'+i,bytes:u8})}
          const complete=s.finalized===true&&Number.isSafeInteger(s.chunkCount)&&s.chunkCount===cb.buffers.length;
          a.status=complete?'present':'partial';a.reason=complete?null:(s.finalized?'finalized_chunk_count_mismatch':'recording_not_finalized_durable_prefix_only');
        }catch(e){a.status='missing';a.reason='vault_read_failed:'+String(e&&e.message||e).replace(/[^A-Z_]/g,'').slice(0,50)}
      }
      audio.push(a);audioChunksTotal+=a.chunks.length;
    }
    const rec=buildRecord({ownerId,encId,row,events:evs,eventsAvailable,archive,audio:audio.map(a=>({...a,finalized_at:ss.find(s=>s.sessionId===a.session_id)?.finalizedAt})),includeAudio});
    if(row){const fs=await sha(canonical(rec.structured_fields.fields_all));rec.structured_fields.fields_sha256=fs;rec.final_reviewed.fields_sha256=fs;rec.provenance.processing_meta_sha256=await sha(canonical(row.processing_meta||{}))}
    rec.audio.sessions=audio.length?audio.map(a=>({session_id:a.session_id,status:a.status,reason:a.reason,finalized:a.finalized,expected_chunks:a.expected_chunks,included_chunks:a.chunks.length,mime:a.mime})):[];
    rec.audio.status=!includeAudio?'not_requested':audio.length?(audio.every(a=>a.status==='present')?'present':audio.some(a=>a.status==='present'||a.status==='partial')?'partial':'missing'):'missing';
    if(!audio.length&&includeAudio)rec.audio.reason=vaultAvailable?'no_vault_session_for_this_owner_and_encounter':'vault_unavailable';
    records.push(rec);auditAudio.push({encounter_id:encId,sessions:audio});
  }
  if(!records.length)throw err('EXPORT_NOTHING_TO_EXPORT');
  // incomplete list = every section that is missing/partial (explicit, never invented)
  const flag=(enc,item,s)=>{if(s&&(s.status==='missing'||s.status==='partial'))incomplete.push({encounter_id:enc,item,status:s.status,reason:s.reason||null})};
  for(const r of records){const e=r.encounter_id;flag(e,'local_record',{status:r.local_record==='present'?'present':'missing',reason:'no_local_encounter_record'});flag(e,'transcript.original',r.transcript.original);flag(e,'ai_output_original',r.ai_output_original);flag(e,'radar.snapshot',r.radar.snapshot);flag(e,'structured_fields',r.structured_fields);
    flag(e,'audio',r.audio);for(const s of r.audio.sessions||[])flag(e,'audio.session:'+s.session_id,s)}
  const recItems=[];for(const r of records)recItems.push({ref:'record:'+r.encounter_id,sha256:await sha(canonical(r))});
  const chunkHashes=[];for(const c of chunkItems)chunkHashes.push({ref:c.ref,sha256:await sha(c.bytes)});
  const ownerRef=await sha(ownerId);let chain=await sha('nexa-export-chain-v1|'+ownerRef);const chainItems=[];
  for(const it of [...recItems,...chunkHashes]){chain=await sha(chain+':'+it.ref+':'+it.sha256);chainItems.push({ref:it.ref,sha256:it.sha256,chain})}
  const manifest={schema:'nexa-export-manifest-v1',exporter:EXPORTER_VERSION,created_at:now.toISOString(),owner_ref:ownerRef,
    purpose:'assistential_preservation',trainingAuthorized:false,trainingEligibility:{status:'not_assessed'},
    counts:{encounters:records.length,records:records.length,audio_sessions:auditAudio.reduce((n,x)=>n+x.sessions.length,0),audio_chunks:audioChunksTotal,incomplete:incomplete.length},
    records:recItems,
    audio:auditAudio.flatMap(x=>x.sessions.map(s=>({encounter_id:x.encounter_id,session_id:s.session_id,mime:s.mime,status:s.status,reason:s.reason,finalized:s.finalized,expected_chunks:s.expected_chunks,included_chunks:s.chunks.length,chunks:s.chunks}))),
    incomplete,chain:{algo:'sha256(prev:ref:sha256)',genesis:'sha256("nexa-export-chain-v1|"+owner_ref)',items:chainItems,head:chain}};
  const body=te.encode(JSON.stringify({manifest,records})),segs=[body,...chunkItems.map(c=>c.bytes)];
  const hdr={format:'nexa-export',version:1,created_at:manifest.created_at,cipher:'AES-256-GCM',...k.hdr,owner_ref:ownerRef,
    counts:{...manifest.counts,segments:segs.length},chain_head:chain,segment_lengths:segs.map(s=>12+s.length+16)};
  const hb=te.encode(JSON.stringify(hdr)),hh=await sha(hb),len=new Uint8Array(4);new DataView(len.buffer).setUint32(0,hb.length,false);
  const out=[MAGIC,len,hb];
  for(let i=0;i<segs.length;i++){const iv=crypto.getRandomValues(new Uint8Array(12));
    out.push(cat([iv,new Uint8Array(await sub().encrypt({name:'AES-GCM',iv,additionalData:te.encode('nexa-export-v1|'+hh+'|'+i)},k.key,segs[i]))]))}
  const bytes=cat(out),stamp=now.toISOString().replace(/[-:]/g,'').replace(/\..+/,'');
  const result={bytes,filename:'nexa-'+ownerRef.slice(0,8)+'-'+stamp+'.nexa-export',
    summary:{mode:hdr.mode,encounters:records.length,audio_sessions:manifest.counts.audio_sessions,audio_chunks:audioChunksTotal,incomplete:incomplete.length,incomplete_items:incomplete.map(x=>x.item+':'+x.status),chain_head:chain,file_sha256:await sha(bytes),file_bytes:bytes.length,owner_ref:ownerRef}};
  if(activeOwner()!==ownerId)throw err('EXPORT_OWNER_CHANGED');
  builtFor.set(result,ownerId);
  return result;
}
function download(res){
  const owner=builtFor.get(res);
  if(!owner||activeOwner()!==owner)throw err('EXPORT_OWNER_CHANGED');
  const url=URL.createObjectURL(new Blob([res.bytes],{type:'application/octet-stream'})),a=document.createElement('a');
  a.href=url;a.download=res.filename;a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/* ---------- UI: only attached by the page's pilot control, only for the active, authenticated pilot physician ---------- */
let state={active:false,ownerId:null},btn=null,panel=null;
const ui=()=>{
  if(panel?.isConnected){panel.hidden=!panel.hidden;return}
  panel=document.createElement('div');panel.id='nexaLocalExportPanel';panel.style.cssText='margin-top:8px;padding:8px;border:1px solid var(--nexa-line,#cfd8d6);border-radius:8px;font-size:12px;line-height:1.4';
  panel.innerHTML='<div><strong>Cópia cifrada das consultas deste aparelho</strong></div><p style="margin:4px 0">Cole a CHAVE PÚBLICA de recuperação (a chave privada fica guardada offline com o médico). Nada é enviado: o arquivo é gerado e baixado neste aparelho.</p>'
   +'<textarea id="nexaExportPub" rows="2" style="width:100%;box-sizing:border-box" placeholder="nexapub1-…" aria-label="Chave pública de recuperação"></textarea>'
   +'<label style="display:block;margin-top:4px"><input type="checkbox" id="nexaExportAudio"> Incluir áudio protegido autorizado</label>'
   +'<details style="margin-top:4px"><summary>Alternativa: senha (menos segura)</summary><input type="password" id="nexaExportPass" autocomplete="new-password" style="width:100%;box-sizing:border-box" aria-label="Senha do arquivo (mín. 12 caracteres)"></details>'
   +'<button type="button" id="nexaExportGo" class="btn ghost" style="margin-top:6px">Gerar arquivo cifrado</button><div id="nexaExportMsg" role="status" aria-live="polite" style="margin-top:4px"></div>';
  btn.after(panel);const currentPanel=panel,$=s=>currentPanel.querySelector(s),msg=t=>{$('#nexaExportMsg').textContent=t};
  const recoveryKeySlot='nexa.export.recoveryPub.'+state.ownerId;
  try{const p=localStorage.getItem(recoveryKeySlot);if(p)$('#nexaExportPub').value=p}catch{}
  $('#nexaExportGo').onclick=async()=>{
    const go=$('#nexaExportGo');go.disabled=true;msg('Gerando…');
    try{
      if(!state.active||!state.ownerId)throw err('EXPORT_NOT_ACTIVE');
      const pub=$('#nexaExportPub').value.trim(),pass=$('#nexaExportPass').value;
      const ownerId=state.ownerId;
      const res=await build({ownerId,recipientPublicKey:pass?undefined:pub,passphrase:pass||undefined,includeAudio:$('#nexaExportAudio').checked});
      if(!state.active||state.ownerId!==ownerId||panel!==currentPanel)throw err('EXPORT_OWNER_CHANGED');
      if(pub&&!pass)try{localStorage.setItem(recoveryKeySlot,pub)}catch{}
      download(res);
      msg('Arquivo gerado: '+res.summary.encounters+' consulta(s), '+res.summary.audio_chunks+' trecho(s) de áudio, '+res.summary.incomplete+' item(ns) INCOMPLETO(S). Ainda NÃO é um backup aprovado: mova o arquivo para um destino independente aprovado e confira com a ferramenta de verificação (hash da cadeia '+res.summary.chain_head.slice(0,12)+').');
    }catch(e){msg('Não foi possível gerar a cópia ('+String(e&&e.code||e&&e.message||e).replace(/[^A-Z_]/g,'').slice(0,50)+'). Nada foi alterado.')}
    finally{go.disabled=false}
  };
};
let retry=null;
function ensure(tries=0){
  clearTimeout(retry);const host=document.getElementById('nexaVaultPilotControl');
  if(!state.active){btn?.remove();panel?.remove();btn=null;panel=null;return}
  if(!host||!host.isConnected){if(tries<60)retry=setTimeout(()=>ensure(tries+1),1000);return}   // the pilot control is attached to the page a little after sign-in
  if(!btn||btn.parentElement!==host){btn?.remove();btn=document.createElement('button');btn.type='button';btn.id='nexaLocalExportBtn';btn.className='btn ghost';btn.style.marginTop='4px';btn.style.marginLeft='6px';btn.textContent='Exportar cópia cifrada';btn.onclick=ui;host.append(btn)}
}
function sync({active,ownerId}={}){const prev=state.ownerId;
  if(active!==true||String(ownerId||'').toLowerCase()!==prev){try{window.nexaCaptureV516?.lock?.()}catch{}}   // S9.1: logout / account switch drops in-memory capture state (encrypted rows stay)
  state={active:active===true,ownerId:active===true?String(ownerId||'').toLowerCase():null};if(prev!==state.ownerId){panel?.remove();panel=null}ensure()}
window.nexaLocalExportS90=Object.freeze({build,download,sync,canonical,exporterVersion:EXPORTER_VERSION,mode:'local_candidate_not_deployed',trainingAuthorized:false});
})();
