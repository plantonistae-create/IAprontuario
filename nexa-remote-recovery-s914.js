/* NEXA S9.14 — remote TEXT preservation: honest indicators + minimal owner recovery UI. Clinical TEXT only (transcript original/revisions, physician reviews, fields, provenance) — NOT the audio backup.
 * Active only while the individual pilot scope is on (index.html decides; `active()`), never creates records, never deletes anything, never overwrites a local version silently:
 *   restore = (a) no local record -> adopt; (b) identical local -> no-op; (c) different local -> kept untouched, the remote version can only be restored as a SEPARATE local copy (new id, marked restored_from);
 *   the same remote head is never restored twice (idempotent guard per owner+encounter+head). Integrity = server verify_chain AND client-side link/digest checks. Export = passphrase-encrypted (PBKDF2-SHA256 600k + AES-256-GCM), file never contains keys.
 * Listing uses public.nexa_capture_list when the server has it (S9.14 proposal, not applied); otherwise it falls back to the owner's own consultation_history encounter ids (RLS: own rows). */
(()=>{
'use strict';
if(window.nexaRemoteRecoveryS914)return;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,te=new TextEncoder();
let cfg=null,timer=null,panelOpen=false;const st={enc:null,local:false,pending:0,failure:false,remote:null,lastState:null};
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',te.encode(t)));
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v);
const $=id=>document.getElementById(id);
const owner=()=>{try{return cfg?String(cfg.owner()||''):''}catch{return''}};
const active=()=>{try{return!!cfg&&cfg.active()===true&&!!owner()}catch{return false}};
const transport=()=>window.nexaPreservationAdaptersV523.capture({sb:cfg.sb});
const autosave=()=>cfg.autosave();
/* ---------- indicators (state of the CURRENT encounter) ---------- */
const CHIPS=[['local','Preservado localmente'],['pending','Sincronização pendente'],['remote','Confirmado remotamente'],['failure','Falha de persistência'],['recovery','Recuperação disponível']];
function paint(){
 if(active())mount();else{$('nexaRemoteTextDock')?.remove();return}
 const box=$('nexaRemoteTextStatus'),btn=$('nexaRemoteRecoveryBtn');
 if(box)box.hidden=!active();if(btn)btn.hidden=!active();if(!box||!active())return;
 const on={local:st.local,pending:st.pending>0,remote:!!st.remote&&st.pending===0&&!st.failure,failure:st.failure,recovery:!!st.remote&&st.remote.records>0};
 const txt={local:'Preservado localmente',pending:'Sincronização pendente'+(st.pending>0?' ('+st.pending+')':''),remote:'Confirmado remotamente'+(st.remote?' ('+st.remote.records+' registros)':''),failure:'Falha de persistência',recovery:'Recuperação disponível'};
 box.setAttribute('aria-label','Preservação remota do texto clínico (não inclui áudio)');
 box.innerHTML='<span class="nexa-rt-title">Texto clínico (não é backup de áudio)</span>'+CHIPS.map(([k])=>'<span class="nexa-rt-chip" data-k="'+k+'" data-on="'+(on[k]?'1':'0')+'" style="margin-left:6px;opacity:'+(on[k]?1:.4)+(k==='failure'&&on[k]?';color:#a33b3b;font-weight:700':'')+'">'+(on[k]?'● ':'○ ')+txt[k]+'</span>').join('');
}
async function refresh(){
 if(!active()){st.enc=null;paint();return}
 try{
  const a=autosave(),enc=a?.currentEncounterId?.()||null;if(enc!==st.enc){st.enc=enc;st.local=false;st.pending=0;st.failure=false;st.remote=null}
  if(enc&&UUID.test(enc)){const rec=await a.get(enc).catch(()=>null);st.local=!!rec&&rec.owner_user_id===owner()&&!rec.hidden_other_owner}
  const cap=window.nexaCaptureV516;let pend=[];try{pend=(await cap.pending()).filter(p=>p.encounterId===enc)}catch{}
  st.pending=pend.length;
  const cs=cap.state?.()||{};st.failure=!!cs.captureStorageFailed||['attention','storage_failed'].includes(st.lastState)||pend.some(p=>p.attempts>=8);
  if(enc&&st.pending===0&&!st.failure&&st.local){   // a remote confirmation is only claimed after the SERVER's verify_chain says so
   try{const v=await transport().verifyChain(enc);st.remote=v&&v.valid===true&&Number(v.records)>0?{records:Number(v.records),head:String(v.head||'').slice(0,12)}:null}catch{st.remote=null}
  }else if(st.pending>0)st.remote=null;
 }catch{}
 paint();
}
const soon=()=>{clearTimeout(timer);timer=setTimeout(()=>void refresh(),400)};
for(const ev of['nexa:encounter-local-saved','nexa:encounter-synced','nexa:consultation-reset'])window.addEventListener(ev,soon);
window.addEventListener('nexa:encounter-local-save-failed',()=>{st.failure=true;paint()});
window.addEventListener('nexa:capture-state',e=>{st.lastState=e.detail?.state||null;soon()});
setInterval(()=>{if(active()&&!document.hidden)void refresh()},6000);
/* ---------- listing / loading / integrity ---------- */
async function list(){
 if(!active())throw new Error('REMOTE_SCOPE_INACTIVE');
 const r=await cfg.sb.rpc('nexa_capture_list',{p_limit:50});
 if(!r.error&&Array.isArray(r.data))return{source:'server',items:r.data.map(x=>({encounter_id:x.encounter_id,records:x.records,last_at:x.last_at,head:String(x.head_digest||'').slice(0,12)}))};
 // fallback: the owner's own history ids (RLS-own); the chain itself is still read from the server per encounter
 const h=await cfg.sb.from('consultation_history').select('encounter_id,created_at').order('created_at',{ascending:false}).limit(50);
 const seen=new Set(),items=[];for(const x of h.data||[]){const e=String(x.encounter_id||'');if(UUID.test(e)&&!seen.has(e)){seen.add(e);items.push({encounter_id:e,records:null,last_at:x.created_at,head:null})}}
 return{source:'history',items};
}
async function inspect(enc){
 if(!active())throw new Error('REMOTE_SCOPE_INACTIVE');if(!UUID.test(String(enc)))throw new Error('ENCOUNTER_INVALID');
 const t=transport(),[chain,ver]=await Promise.all([t.readChain(enc),t.verifyChain(enc)]);
 const problems=[];let prev='0'.repeat(64);
 for(let i=0;i<chain.length;i++){const r=chain[i];if(r.seq!==i+1)problems.push('SEQ@'+(i+1));if(r.parent_digest!==prev)problems.push('LINK@'+(i+1));prev=r.record_digest;
  if(r.kind==='transcript_final'&&r.payload?.text_digest&&await sha(r.payload.text||'')!==r.payload.text_digest)problems.push('TEXT_DIGEST@'+(i+1));
  if(r.kind==='transcript_corrected'&&r.payload?.corrected_digest&&await sha(r.payload.text||'')!==r.payload.corrected_digest)problems.push('CORR_DIGEST@'+(i+1))}
 if(!ver||ver.valid!==true||Number(ver.records)!==chain.length)problems.push('SERVER_VERIFY');
 const by=k=>chain.filter(r=>r.kind===k);
 const versions={original:by('transcript_final')[0]||by('transcript_provisional').at(-1)||null,corrections:by('transcript_corrected'),reviews:chain.filter(r=>r.kind==='physician_edit'&&r.payload?.physician_review===true),edits:by('physician_edit'),fields:by('clinical_fields'),provenance:by('provenance')[0]||null};
 return{encounter_id:enc,records:chain.length,head:String(ver?.head||'').slice(0,12),integrity:problems.length===0?'ok':'failed',problems,versions,chain};
}
function target(ins){const v=ins.versions;const last=(a)=>a.length?a[a.length-1]:null;const rev=last(v.reviews)||last(v.edits),f=rev?.payload?.fields||last(v.fields)?.payload?.fields||null;return f&&typeof f==='object'?f:null}
async function restore(enc,{asCopy=false}={}){
 const ins=await inspect(enc);if(ins.integrity!=='ok')return{status:'blocked_integrity',problems:ins.problems};
 const fields=target(ins);if(!fields)return{status:'nothing_to_restore'};
 const o=owner(),a=autosave(),guardKey='nexa-restore-s914-'+o+'-'+enc+'-'+ins.head+(asCopy?'-copy':'');
 let prior=null;try{prior=localStorage.getItem(guardKey)}catch{}
 if(prior)return{status:'already_restored',as:prior};   // idempotent: this remote head was already restored on this device
 const local=await a.get(enc).catch(()=>null);
 const same=local&&!local.hidden_other_owner&&local.owner_user_id===o&&await sha(stable(local.fields||{}))===await sha(stable(fields));
 if(local&&same)return{status:'already_present'};
 if(local&&!asCopy)return{status:'local_differs_kept',message:'Existe versão local diferente; nada foi alterado. Restaure como cópia separada se desejar.'};
 const id=asCopy?crypto.randomUUID():enc;
 const row={id,encounter_id:id,user_id:o,owner_user_id:o,fields,status:'draft',processing_meta:{restored_from:{encounter_id:enc,head:ins.head,source:'remote_text_preservation',restored_at:new Date().toISOString()}},created_at:new Date().toISOString()};
 const saved=await a.adoptExisting(row);if(!saved)return{status:'restore_failed'};
 try{localStorage.setItem(guardKey,id)}catch{}
 try{window.dispatchEvent(new CustomEvent('nexa:remote-restored',{detail:{encounter_id:enc,local_id:id,copy:asCopy}}))}catch{}
 return{status:asCopy?'restored_as_copy':'restored',local_id:id};
}
/* ---------- encrypted export of the recovered data (passphrase; no key is stored) ---------- */
async function exportEncrypted(enc,passphrase){
 if(typeof passphrase!=='string'||passphrase.length<12)throw new Error('PASSPHRASE_TOO_SHORT');
 const ins=await inspect(enc);if(ins.integrity!=='ok')throw new Error('INTEGRITY_FAILED');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const base=await crypto.subtle.importKey('raw',te.encode(passphrase.normalize('NFKC')),'PBKDF2',false,['deriveKey']);
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt']);
 const header={format:'nexa-remote-text-export-s914/1',kdf:'PBKDF2-SHA256',iterations:600000,salt:btoa(String.fromCharCode(...salt)),iv:btoa(String.fromCharCode(...iv)),owner:owner(),encounter_id:enc,records:ins.records,head:ins.head,trainingAuthorized:false,audio_included:false};
 const body=te.encode(JSON.stringify({chain:ins.chain,integrity:ins.integrity,exported_at:new Date().toISOString()}));
 const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(JSON.stringify(header))},key,body));
 return JSON.stringify({header,ct:btoa(String.fromCharCode(...ct))});
}
/* ---------- minimal UI ---------- */
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function openPanel(){
 let p=$('nexaRemoteRecoveryPanel');if(!p){p=document.createElement('div');p.id='nexaRemoteRecoveryPanel';p.setAttribute('role','dialog');p.setAttribute('aria-label','Recuperar texto clínico preservado');p.style.cssText='position:fixed;inset:5% 5%;z-index:9000;background:var(--surface,#fff);color:var(--ink,#18312b);border:1px solid var(--hair,#dbe6e2);border-radius:12px;padding:14px;overflow:auto;box-shadow:0 12px 40px rgba(0,0,0,.25)';document.body.appendChild(p)}
 p.hidden=false;panelOpen=true;
 p.innerHTML='<div style="display:flex;justify-content:space-between;gap:8px"><b>Texto clínico preservado no servidor</b><button type="button" id="nexaRRClose" class="btn ghost">Fechar</button></div><p style="font-size:12px;margin:6px 0">Somente texto (original, correções, revisões, campos, proveniência). Não é backup de áudio. Nada é apagado nem sobrescrito automaticamente.</p><div id="nexaRRList" role="status">Carregando…</div><div id="nexaRRDetail"></div>';
 $('nexaRRClose').onclick=()=>{p.hidden=true;panelOpen=false};
 try{
  const l=await list();$('nexaRRList').innerHTML=(l.source==='history'?'<p style="font-size:12px">Listagem pelo histórico próprio (a listagem do servidor ainda não está disponível).</p>':'')+(l.items.length?'<ul style="list-style:none;padding:0">'+l.items.map(x=>'<li style="margin:4px 0"><button type="button" class="btn ghost" data-enc="'+esc(x.encounter_id)+'">'+esc((x.last_at||'').slice(0,16).replace('T',' '))+' · '+esc(x.encounter_id.slice(0,8))+(x.records!=null?' · '+x.records+' registros':'')+'</button></li>').join('')+'</ul>':'<p>Nenhum atendimento preservado encontrado.</p>');
  $('nexaRRList').querySelectorAll('button[data-enc]').forEach(b=>b.onclick=()=>void showDetail(b.dataset.enc));
 }catch(e){$('nexaRRList').textContent='Não foi possível listar ('+String(e.message||e).slice(0,40)+').'}
}
async function showDetail(enc){
 const d=$('nexaRRDetail');d.innerHTML='Verificando…';
 try{
  const i=await inspect(enc),v=i.versions;
  const row=(label,r)=>r?'<li><b>'+esc(label)+'</b> (registro '+r.seq+') <button type="button" class="btn ghost" data-seq="'+r.seq+'">Ver</button></li>':'';
  d.innerHTML='<h4>Atendimento '+esc(enc.slice(0,8))+'</h4><p>Integridade: <b>'+(i.integrity==='ok'?'verificada ('+i.records+' registros, cabeça '+esc(i.head)+')':'FALHOU '+esc(i.problems.join(', ')))+'</b></p><ul>'+row('Original da transcrição',v.original)+v.corrections.map((r,n)=>row('Correção '+(n+1)+' (versão '+(r.payload?.version||n+2)+')',r)).join('')+v.reviews.map((r,n)=>row('Revisão do médico '+(n+1),r)).join('')+v.fields.map((r,n)=>row('Campos estruturados pela IA '+(n+1),r)).join('')+row('Proveniência',v.provenance)+'</ul><textarea id="nexaRRView" readonly rows="8" style="width:100%" aria-label="Versão selecionada"></textarea><div style="margin-top:6px"><button type="button" class="btn" id="nexaRRRestore">Restaurar neste aparelho</button> <button type="button" class="btn ghost" id="nexaRRCopy">Restaurar como cópia</button> <button type="button" class="btn ghost" id="nexaRRExport">Exportar cifrado</button></div><div id="nexaRRMsg" role="status"></div>';
  d.querySelectorAll('button[data-seq]').forEach(b=>b.onclick=()=>{const r=i.chain.find(x=>x.seq===Number(b.dataset.seq));$('nexaRRView').value=r.payload?.text!=null?r.payload.text:JSON.stringify(r.payload?.fields||r.payload,null,2)});
  const say=m=>{$('nexaRRMsg').textContent=m};
  const MSG={restored:'Restaurado neste aparelho.',restored_as_copy:'Restaurado como cópia separada.',already_present:'A versão idêntica já está neste aparelho.',already_restored:'Esta versão já foi restaurada anteriormente.',local_differs_kept:'Há uma versão local diferente: nada foi alterado. Use "Restaurar como cópia".',blocked_integrity:'Integridade falhou: nada foi restaurado.',nothing_to_restore:'Não há campos para restaurar.',restore_failed:'Falha ao restaurar.'};
  $('nexaRRRestore').onclick=async()=>{try{say(MSG[(await restore(enc)).status]||'Concluído.')}catch(e){say('Falha: '+String(e.message).slice(0,40))}};
  $('nexaRRCopy').onclick=async()=>{try{say(MSG[(await restore(enc,{asCopy:true})).status]||'Concluído.')}catch(e){say('Falha: '+String(e.message).slice(0,40))}};
  $('nexaRRExport').onclick=async()=>{const pw=prompt('Senha para cifrar o arquivo (mín. 12 caracteres). Ela não é armazenada.');if(!pw)return;try{const blob=new Blob([await exportEncrypted(enc,pw)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='nexa-texto-'+enc.slice(0,8)+'.nexa-texto';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);say('Arquivo cifrado gerado.')}catch(e){say('Falha: '+String(e.message).slice(0,40))}};
 }catch(e){d.textContent='Não foi possível carregar ('+String(e.message||e).slice(0,40)+').'}
}
function mount(){
 if($('nexaRemoteTextDock')&&$('nexaRemoteTextDock').isConnected)return;
 // a small fixed dock: visible in EVERY phase (consult, review) and viewport; created only for physicians inside the individual scope (see paint()), removed when they leave it
 const dock=document.createElement('div');dock.id='nexaRemoteTextDock';dock.style.cssText='position:fixed;left:10px;bottom:'+(window.innerWidth<800?'78px':'12px')+';z-index:7000;max-width:min(92vw,520px);background:var(--surface,#fff);color:var(--ink,#18312b);border:1px solid var(--hair,#dbe6e2);border-radius:10px;padding:6px 8px;box-shadow:0 4px 18px rgba(0,0,0,.12)';
 const box=document.createElement('div');box.id='nexaRemoteTextStatus';box.className='status';box.hidden=true;box.setAttribute('role','status');box.setAttribute('aria-live','polite');box.style.fontSize='12px';dock.append(box);
 const b=document.createElement('button');b.type='button';b.id='nexaRemoteRecoveryBtn';b.className='btn ghost';b.hidden=true;b.style.marginTop='4px';b.textContent='Recuperar texto preservado';b.onclick=()=>void openPanel();dock.append(b);document.body.appendChild(dock);
}
function configure(c){cfg=c;mount();void refresh()}
window.nexaRemoteRecoveryS914=Object.freeze({configure,refresh,list,inspect,restore,exportEncrypted,openPanel,state:()=>({...st}),mode:'pilot_scoped_not_enabled_by_default',trainingAuthorized:false});
})();
