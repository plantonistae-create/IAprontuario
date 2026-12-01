/* NEXA v18.9.7 · durable History + My Style + audit-safe finalize · 2026-09-06 */
(()=>{
'use strict';
if(window.__NEXA_HISTORY_STYLE_AUDIT_V18_9_7__)return;
window.__NEXA_HISTORY_STYLE_AUDIT_V18_9_7__=true;
const $=id=>document.getElementById(id),q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
const CLEAR_SEL='#resetBtn,#nexaRadarResetBtn,#nfClear,#nfTopClear,#nexaNewCaseBtn';
let busy=false,bypass=false,historyRefreshPromise=null,historyRowsCache=[],historySearchTimer=null;
const prof=()=>{try{return window.nexaClinicalRuntime18121?.getProfile?.()||window.currentProf||(typeof currentProf!=='undefined'?currentProf:null)}catch{return window.currentProf||null}};
const client=()=>{try{return window.nexaClinicalSupabase18101||null}catch{return null}};
const fieldsNow=()=>{try{return typeof collect==='function'?collect():{}}catch{return{}}};
const meaningful=f=>Object.values(f||{}).some(v=>typeof v==='string'&&v.trim());
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function uid(){return String(prof()?.id||'')}
function key(name){return `nexa-v1897-${name}-${uid()||'anon'}`}
function readJson(k,f=[]){try{return JSON.parse(localStorage.getItem(k)||'null')??f}catch{return f}}
function writeJson(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
/* S9.4 — at-rest sealing of the two legacy localStorage clinical stores (history mirror + audit queue).
 * Reuses the per-owner vault crypto through window.nexaLocalSealS93 (AES-GCM, non-extractable key, AAD = owner|queue|key|0). Effective only while the vault pilot is active for the signed-in owner
 * (window.nexaLocalAtRestActive) or a sealed envelope already exists for that owner; otherwise the exact previous plaintext flow runs (no key is ever created here).
 * Sealed envelope lives under "<key>-s94" ({v:1,iv,ct}). The legacy plaintext key is NEVER deleted automatically (purgeLegacyPlaintext({confirm:true}) only, after a verified readback).
 * Fail closed: when sealing is effective and fails, NOTHING is written in plaintext; the rows stay in memory and the physician is told. A sealed envelope that cannot be read is never overwritten. */
const SEAL_SUFFIX='-s94',lsCache=new Map(),lsChain=new Map(),lsBlocked=new Set();
const sealApi=()=>window.nexaLocalSealS93||null;
const hasSealedKey=k=>{try{return localStorage.getItem(k+SEAL_SUFFIX)!==null}catch{return false}};
function sealedMode(name){const k=key(name);if(!uid()||!sealApi())return false;try{if(window.nexaLocalAtRestActive?.(uid())===true)return true}catch{}return hasSealedKey(k)}
const aad=(name,k)=>({ownerId:uid(),queue:'nexa-v1897-'+name,recordId:k,seq:0});
const rowId=(name,r)=>String(name==='auditqueue'?r?.row?.id:r?.id);
function mergeRows(name,sealedRows,legacyRows){const m=new Map();for(const r of legacyRows||[])m.set(rowId(name,r),r);for(const r of sealedRows||[])m.set(rowId(name,r),r);return[...m.values()]}
async function hydrate(name){
 if(!sealedMode(name))return;const k=key(name),have=lsCache.get(k);if(have?.loaded)return have.loaded;
 const entry={rows:[],loaded:null};lsCache.set(k,entry);
 entry.loaded=(async()=>{
  let sealedRows=[],unreadable=false;const raw=(()=>{try{return localStorage.getItem(k+SEAL_SUFFIX)}catch{return null}})();
  if(raw){try{const v=await sealApi().openJson(aad(name,k),JSON.parse(raw));sealedRows=Array.isArray(v?.rows)?v.rows:[]}catch{unreadable=true;lsBlocked.add(k)}}
  const legacy=readJson(k,[]);entry.rows=mergeRows(name,sealedRows,Array.isArray(legacy)?legacy:[]);
  if(!unreadable&&legacy.length&&entry.rows.length>sealedRows.length)await persist(name,k,entry.rows);   // copy-only migration: legacy plaintext stays until an explicit purge
 })();
 try{await entry.loaded}catch{}
 return entry.loaded;
}
async function persist(name,k,rows){
 if(lsBlocked.has(k)){warnSeal('LOCAL_SEALED_UNREADABLE');return false}
 try{const env=await sealApi().sealJson({...aad(name,k),value:{v:1,rows}});localStorage.setItem(k+SEAL_SUFFIX,JSON.stringify(env));
  const back=await sealApi().openJson(aad(name,k),JSON.parse(localStorage.getItem(k+SEAL_SUFFIX)));if(!Array.isArray(back?.rows)||back.rows.length!==rows.length)throw new Error('LOCAL_SEAL_READBACK');return true}
 catch(e){warnSeal(e?.code||e?.message||'LOCAL_SEAL_FAILED');return false}
}
function warnSeal(code){try{window.dispatchEvent(new CustomEvent('nexa:local-seal-failed',{detail:{store:'v1897',code:String(code)}}))}catch{}try{toast('Cópia local protegida indisponível ('+code+'). Nada foi gravado em texto aberto.',true)}catch{}}
function rowsSync(name){const k=key(name);if(sealedMode(name)){const e=lsCache.get(k);if(e?.loaded&&e.rows)return e.rows;void hydrate(name);return readJson(k,[])}return readJson(k,[])}
/* mutate: fn(rows)->rows. Plaintext mode keeps the previous synchronous write. Sealed mode serializes per key: hydrate -> update cache -> seal+verify+persist. Resolves true when durable. */
function mutate(name,fn){
 const k=key(name);
 if(!sealedMode(name)){writeJson(k,fn(readJson(k,[])));return Promise.resolve(true)}
 const prev=lsChain.get(k)||Promise.resolve();
 const run=prev.catch(()=>{}).then(async()=>{await hydrate(name);const e=lsCache.get(k);e.rows=fn(e.rows.slice());return persist(name,k,e.rows)});
 lsChain.set(k,run);return run;
}
async function purgeLegacyPlaintext(opts){
 if(!opts||opts.confirm!==true)return{purged:0,kept:0,reason:'CONFIRM_REQUIRED'};let purged=0,kept=0;
 for(const name of['history','auditqueue']){const k=key(name),legacy=readJson(k,[]);if(!legacy.length&&localStorage.getItem(k)===null)continue;await hydrate(name);
  if(lsBlocked.has(k)){kept++;continue}
  const raw=localStorage.getItem(k+SEAL_SUFFIX);let ok=false;
  try{const v=await sealApi().openJson(aad(name,k),JSON.parse(raw));const ids=new Set((v.rows||[]).map(r=>rowId(name,r)));ok=legacy.every(r=>ids.has(rowId(name,r)))}catch{ok=false}
  if(ok){try{localStorage.removeItem(k);purged++}catch{kept++}}else kept++}
 return{purged,kept};
}
function normalizeHistorySearch(value){return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').replace(/\s+/g,' ').trim()}
function historyTokens(value){return normalizeHistorySearch(value).split(' ').filter(Boolean)}
function historyRowHaystack(row){
 const parts=[];const push=v=>{if(v===null||v===undefined)return;if(typeof v==='string'||typeof v==='number')parts.push(String(v));else if(Array.isArray(v))v.forEach(push);else if(typeof v==='object')Object.values(v).forEach(push)};
 push(row?.fields||{});push(row?.status||'');
 const raw=row?.created_at||row?.updated_at;const d=raw?new Date(raw):null;
 if(d&&!Number.isNaN(d.getTime())){parts.push(d.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}),d.toLocaleDateString('pt-BR'),d.toISOString().slice(0,10))}
 return normalizeHistorySearch(parts.join(' '));
}
function historyMatchesSearch(row,query){const tokens=historyTokens(query);if(!tokens.length)return true;const hay=historyRowHaystack(row);return tokens.every(token=>hay.includes(token))}
function renderHistoryRows(){
 const st=$('n197Status'),list=$('n197List');if(!st||!list)return;
 const query=$('n197Search')?.value||'',rows=historyRowsCache,visible=rows.filter(r=>historyMatchesSearch(r,query));
 st.textContent=query?`${visible.length} de ${rows.length} atendimento${rows.length===1?'':'s'} encontrado${visible.length===1?'':'s'}`:`${rows.length} consulta${rows.length===1?'':'s'} encontrada${rows.length===1?'':'s'}${rows.some(r=>r._local_pending)?' · há sincronização pendente':''}`;
 list.replaceChildren();
 if(!rows.length){list.innerHTML='<div class="n197-empty">Nenhuma consulta encontrada nos últimos 7 dias.</div>';return}
 if(!visible.length){list.innerHTML='<div class="n197-empty">Nenhum atendimento encontrado para esta busca.</div>';return}
 for(const r of visible){const f=r.fields||{},a=document.createElement('article');a.className='n197-item';const title=(f.queixa_principal||f.hda||'Consulta').trim().slice(0,100)||'Consulta',prev=(f.hda||f.hipotese_diagnostica||f.conduta||'').trim().slice(0,260);a.innerHTML=`<div><div class="n197-title">${esc(title)}</div><div class="n197-meta">${esc(new Date(r.created_at||r.updated_at||Date.now()).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}))}${r._local_pending?' · aguardando sincronização':''}</div>${prev?`<div class="n197-preview">${esc(prev)}</div>`:''}</div><div><button class="n197-btn" type="button">Reabrir</button></div>`;a.querySelector('button').onclick=()=>reopen(r);list.appendChild(a)}
}
function toast(msg,err=false){let e=$('nexa197Toast');if(!e){e=document.createElement('div');e.id='nexa197Toast';document.body.appendChild(e)}e.textContent=msg;e.classList.toggle('err',err);e.classList.add('on');clearTimeout(e.__t);e.__t=setTimeout(()=>e.classList.remove('on'),3800)}
function installCss(){if($('nexa197Style'))return;const s=document.createElement('style');s.id='nexa197Style';s.textContent=`#nexa197History{width:100%;padding:16px;border:1px solid var(--nf-line,var(--hair));border-radius:14px;background:var(--nf-card,var(--surface));color:var(--nf-text,var(--ink));box-sizing:border-box}.n197-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:12px}.n197-head h2{margin:2px 0;font-size:20px}.n197-head p,.n197-status{margin:0;color:var(--nf-muted,var(--muted));font-size:11px}.n197-btn{border:1px solid var(--nf-line,var(--hair));border-radius:9px;background:var(--nf-card2,var(--surface2));color:var(--nf-text,var(--ink));padding:8px 10px;font-weight:800}.n197-search{display:flex;gap:8px;margin:10px 0}.n197-search input{width:100%;min-width:0;border:1px solid var(--nf-line,var(--hair));border-radius:10px;background:var(--nf-card2,var(--surface2));color:var(--nf-text,var(--ink));padding:10px 11px;font:700 11px/1.2 system-ui;outline:none}.n197-search input:focus{border-color:var(--nf-teal,var(--accent));box-shadow:0 0 0 2px color-mix(in srgb,var(--nf-teal,var(--accent)) 18%,transparent)}.n197-list{display:grid;gap:8px;margin-top:9px}.n197-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;padding:11px;border:1px solid var(--nf-line,var(--hair));border-radius:10px;background:var(--nf-card2,var(--surface2))}.n197-title{font-size:12px;font-weight:850}.n197-meta{font-size:9.5px;color:var(--nf-muted,var(--muted));margin-top:2px}.n197-preview{font-size:10.5px;margin-top:6px;opacity:.86;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.n197-empty{padding:22px;text-align:center;border:1px dashed var(--nf-line,var(--hair));border-radius:10px;color:var(--nf-muted,var(--muted))}#nexa197StyleModal{position:fixed;z-index:26000;inset:0;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(5,20,32,.58);backdrop-filter:blur(4px)}#nexa197StyleModal.open{display:flex}.n197-dialog{width:min(920px,100%);max-height:92dvh;overflow:auto;padding:16px;border-radius:15px;border:1px solid var(--nf-line,var(--hair));background:var(--nf-card,var(--surface));color:var(--nf-text,var(--ink))}.n197-top{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--nf-line,var(--hair));padding-bottom:12px}.n197-top h2{margin:0}.n197-tools{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.n197-style-item{padding:11px;border:1px solid var(--nf-line,var(--hair));border-radius:10px;background:var(--nf-card2,var(--surface2))}.n197-style-item+.n197-style-item{margin-top:8px}.n197-style-item p{font-size:10.5px;white-space:pre-wrap}.n197-form{display:none;border-top:1px solid var(--nf-line,var(--hair));margin-top:12px;padding-top:12px}.n197-form.open{display:block}.n197-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}#nexa197Toast{position:fixed;z-index:30000;right:16px;bottom:90px;max-width:min(430px,calc(100vw - 32px));padding:10px 12px;border-radius:10px;background:#e9f8f3;border:1px solid #9bd9c8;color:#0b6f61;font:800 11px/1.3 system-ui;opacity:0;transform:translateY(6px);pointer-events:none;transition:.18s}#nexa197Toast.on{opacity:1;transform:none}#nexa197Toast.err{background:#fff0f1;border-color:#e1a0a7;color:#8e2931}@media(max-width:900px){#nexa197History{padding:12px}.n197-item{grid-template-columns:1fr}.n197-grid{grid-template-columns:1fr}#nexa197StyleModal{padding:8px;align-items:flex-end}.n197-dialog{max-height:94dvh;border-radius:15px 15px 0 0}}`;document.head.appendChild(s)}
function localRows(){return rowsSync('history')}
function mirrorRows(list){const add=(list||[]).filter(r=>r?.id);if(!add.length)return Promise.resolve(true);return mutate('history',rows=>{const ids=new Set(add.map(r=>String(r.id)));const out=rows.filter(x=>!ids.has(String(x.id)));for(const r of add.slice().reverse())out.unshift(r);return out.slice(0,120)})}
function mirrorRow(row){return mirrorRows([row])}
function importNativeMemory(){try{if(Array.isArray(history))void mirrorRows(history)}catch{}}
async function dbRows(){const p=prof(),c=client();if(!p?.id||!c)throw new Error('Sessão clínica ainda não está pronta.');const cutoff=new Date(Date.now()-7*864e5).toISOString();let r=await c.from('consultation_history').select('*').eq('user_id',p.id).gte('created_at',cutoff).order('created_at',{ascending:false});if(r.error)r=await c.from('consultation_history').select('id,fields,created_at,updated_at,status').eq('user_id',p.id).gte('created_at',cutoff).order('created_at',{ascending:false});if(r.error)throw r.error;return r.data||[]}
async function persistCase(fields){const p=prof(),c=client();if(!p?.id||!c)throw new Error('Sessão clínica indisponível.');if(!meaningful(fields))throw new Error('Não há conteúdo clínico para salvar.');const now=new Date().toISOString();let id='';try{id=String(activeHistoryId||'')}catch{};if(!id)id=crypto.randomUUID();let meta={};try{meta=lastProcessedMeta||{}}catch{};const row={id,user_id:p.id,fields,status:'draft',consent_recorded_at:meta?.consentRecordedAt||now,processing_meta:meta,created_at:now,updated_at:now};await mirrorRow({...row,_local_pending:true});let res;if(typeof activeHistoryId!=='undefined'&&activeHistoryId){res=await c.from('consultation_history').update({fields,updated_at:now,status:'draft',processing_meta:meta}).eq('id',id).eq('user_id',p.id).select().maybeSingle()}else{res=await c.from('consultation_history').insert(row).select().maybeSingle()}if(res?.error)throw res.error;const saved=res?.data||row;try{activeHistoryId=id}catch{};try{const i=history.findIndex(x=>String(x.id)===id);if(i>=0)history[i]=saved;else history.unshift(saved)}catch{};await mirrorRow({...saved,_local_pending:false});return saved}
function coreContext(fields){let hyp={status:'pending',ai:'',final:fields.hipotese_diagnostica||'',cid:'',source:''},plan=null,radar={chief_complaint:fields.queixa_principal||'',covered:[],missing:[],questions:[],alerts:[]};try{hyp={status:hypothesisReview?.status||'pending',ai:hypothesisReview?.ai||'',final:hypothesisReview?.final||'',cid:hypothesisReview?.cid||'',source:hypothesisReview?.source||''}}catch{};try{plan=clinicalPlanCache?.both||{exams:clinicalPlanCache?.exams||null,prescription:clinicalPlanCache?.prescription||null}}catch{};try{radar={chief_complaint:radarState?.chief_complaint||fields.queixa_principal||'',covered:radarState?.covered||[],missing:radarState?.missing||[],questions:radarState?.questions||[],alerts:radarState?.alerts||[]}}catch{};return{schema_version:'2',case_mode:(()=>{try{return typeof mode==='function'?mode():'upper'}catch{return'upper'}})(),hypothesis_validation:hyp,clinical_plan:plan,radar_learning:radar,provenance:{official_source:'final_review',automatic_audit_handoff:true,app_version:(()=>{try{return APP_CONFIG?.appVersion||'unknown'}catch{return'unknown'}})()}}}
async function headers(){
 const c=client(),runtime=window.nexaClinicalRuntime18121||{};if(!c?.auth?.getSession)throw new Error('Sessão expirada.');
 let {data,error}=await c.auth.getSession(),session=data?.session;if(error||!session?.access_token)throw new Error('Sessão expirada.');
 const key=String(c.supabaseKey||runtime.publishableKey||'');
 return{Authorization:`Bearer ${session.access_token}`,...(key?{apikey:key}:{}),'Content-Type':'application/json'}
}
function auditEndpoint(){const c=client(),runtime=window.nexaClinicalRuntime18121||{},base=String(c?.supabaseUrl||runtime.supabaseUrl||''),path=String(runtime.appConfig?.submitAuditPath||'/functions/v1/submit-audit-case');return base?base+path:path}
async function sendAudit(row){
 const payload={source_consultation_id:String(row.id),fields:row.fields||{},core_context:coreContext(row.fields||{})},endpoint=auditEndpoint();if(!endpoint)throw new Error('Endpoint de auditoria indisponível.');
 let r=await fetch(endpoint,{method:'POST',headers:await headers(),body:JSON.stringify(payload)}),d=await r.json().catch(()=>({}));
 if(r.status===401){
  const c=client(),refreshed=await c?.auth?.refreshSession?.().catch?.(()=>null),session=refreshed?.data?.session;
  if(session?.access_token){const runtime=window.nexaClinicalRuntime18121||{},key=String(c?.supabaseKey||runtime.publishableKey||'');r=await fetch(endpoint,{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,...(key?{apikey:key}:{}),'Content-Type':'application/json'},body:JSON.stringify(payload)});d=await r.json().catch(()=>({}))}
 }
 if(!r.ok&&d.error!=='ALREADY_SUBMITTED'&&d.error!=='ALREADY_REVIEWED')throw new Error(d.error||`Falha ao enviar para auditoria (${r.status}).`);return true
}
function queueAudit(row,reason){return mutate('auditqueue',cur=>{const arr=cur.filter(x=>String(x.row?.id)!==String(row.id));arr.push({row,reason:String(reason||''),queued_at:new Date().toISOString()});return arr.slice(-100)})}
async function retryAudit(){await hydrate('auditqueue');const arr=rowsSync('auditqueue').slice();if(!arr.length||!prof()?.id)return;const sent=new Set(),why=new Map();for(const x of arr){try{await sendAudit(x.row);sent.add(String(x.row?.id))}catch(e){why.set(String(x.row?.id),e.message||String(e))}}const ok=await mutate('auditqueue',cur=>cur.filter(x=>!sent.has(String(x.row?.id))).map(x=>why.has(String(x.row?.id))?{...x,reason:why.get(String(x.row?.id))}:x));if(ok&&arr.length&&!why.size)toast('Fila de auditoria sincronizada.')}
async function finalize(target){if(busy)return;const fields=fieldsNow();if(!meaningful(fields)){bypass=true;target?.click();setTimeout(()=>bypass=false,0);return}if(!confirm('Finalizar esta consulta? O NEXA vai salvá-la no Histórico e enviá-la para Auditoria antes de limpar.'))return;busy=true;try{const row=await persistCase(fields);try{await sendAudit(row);toast('Consulta salva no Histórico e enviada à Auditoria.')}catch(e){await queueAudit(row,e.message);toast('Consulta salva. Auditoria ficou em fila para reenvio automático.',true)};bypass=true;target?.click();setTimeout(()=>bypass=false,0);setTimeout(()=>refreshHistory(true),120)}catch(e){console.error('NEXA v18.9.7 finalize',e);toast(`Consulta não foi apagada: ${e.message||'falha ao salvar.'}`,true)}finally{busy=false}}
function historyHost(){return q('.nexa-stage-view[data-stage="history"]')||$('workspaceHistoryPane')||q('.nexa-stage-view[data-stage="summary"]')}
function historyVisible(){const legacy=q('.nexa-stage-view[data-stage="history"]');if(legacy?.classList.contains('active')&&!legacy.hidden)return true;return !!($('workspaceHistoryPane')?.classList.contains('active')&&document.body.classList.contains('nexa-workspace-only'))}
function ensureHistory(){const host=historyHost();if(!host)return null;let root=$('nexa197History');if(!root){root=document.createElement('section');root.id='nexa197History';root.innerHTML=`<div class="n197-head"><div><span style="font-size:9px;font-weight:900;letter-spacing:.12em;color:var(--nf-teal,var(--accent))">HISTÓRICO</span><h2>Consultas dos últimos 7 dias</h2><p>Casos salvos neste perfil. Uma cópia local protege atendimentos até a sincronização.</p></div><button class="n197-btn" id="n197Refresh">Atualizar</button></div><div class="n197-search"><input id="n197Search" type="search" inputmode="search" autocomplete="off" placeholder="Pesquisar por data, CID, QP, HDA, diagnóstico ou conduta" aria-label="Pesquisar no histórico"></div><div class="n197-status" id="n197Status"></div><div class="n197-list" id="n197List"></div>`;host.prepend(root);$('n197Refresh').onclick=()=>refreshHistory(true)}else if(root.parentElement!==host)host.prepend(root);const search=$('n197Search');if(search&&!search.dataset.nexaBound){search.dataset.nexaBound='1';search.addEventListener('input',()=>{clearTimeout(historySearchTimer);historySearchTimer=setTimeout(renderHistoryRows,150)})}qa('#nexaSevenDayHistory,#nexaHistory196').forEach(x=>x.style.setProperty('display','none','important'));if(host.id==='workspaceHistoryPane'){[$('historyHead'),$('historyBody')].filter(Boolean).forEach(x=>x.style.setProperty('display','none','important'))}return root}
function reopen(r){try{if(typeof fill==='function')fill(r.fields||{});try{activeHistoryId=r._local_pending?null:r.id}catch{};try{lastProcessedMeta=r.processing_meta||{}}catch{};window.nexaShowMedicationReview?.(r.processing_meta?.medication_review);void window.nexaEncounterAutosave18101?.adoptExisting?.(r);q('#nfSide [data-go="summary"]')?.click()||q('#nexaMobileBottomNav [data-mobile-stage="summary"]')?.click();toast('Consulta reaberta.')}catch(e){console.warn('NEXA_HISTORY_REOPEN_FAILED',e?.name||'Error');if(window.__qa)console.warn('NEXA_TEST_REOPEN_CAUSE',String(e?.message||'').slice(0,130));if(window.__qa)console.warn('NEXA_TEST_REOPEN_STACK',String(e?.stack||'').split('\n').slice(0,5).join('|').slice(0,650));toast('Não foi possível reabrir esta consulta.',true)}}
async function syncLocalPending(){
 const c=client(),p=prof();if(!c||!p?.id)return;await hydrate('history');
 for(const r of localRows().filter(x=>x._local_pending&&x.id)){
  try{
   // The legacy local mirror must never overwrite a canonical encounter.
   // Unconditional upsert raced with versioned encounter autosave.
   const {data:existing,error:readError}=await c.from('consultation_history')
     .select('id,fields').eq('id',r.id).eq('user_id',p.id).maybeSingle();
   if(readError)continue;
   if(existing){
    // Mark as synchronized ONLY if the record really matches.
    if(JSON.stringify(existing.fields||{})===JSON.stringify(r.fields||{}))
      await mirrorRow({...r,_local_pending:false});
    continue;
   }
   const payload={id:r.id,user_id:p.id,fields:r.fields||{},status:'draft',
     created_at:r.created_at||new Date().toISOString(),
     updated_at:r.updated_at||new Date().toISOString(),
     ...(r.consent_recorded_at?{consent_recorded_at:r.consent_recorded_at}:{})};
   const inserted=await c.from('consultation_history').insert(payload);
   if(!inserted.error)await mirrorRow({...r,_local_pending:false});
   // An insert collision is preserved locally for manual reconciliation.
  }catch{}
 }
}
async function backfillStyle(){return}
async function refreshHistory(force=false){if(!force&&!historyVisible())return;if(historyRefreshPromise)return historyRefreshPromise;historyRefreshPromise=(async()=>{const root=ensureHistory();if(!root)return;await hydrate('history');importNativeMemory();await syncLocalPending();let db=[];try{db=await dbRows()}catch(e){console.warn('NEXA v18.9.7 history DB',e)}await mirrorRows(db.map(r=>({...r,_local_pending:false})));const cutoff=Date.now()-7*864e5,all=[...db,...localRows().filter(r=>new Date(r.created_at||r.updated_at||0).getTime()>=cutoff)];const map=new Map();all.forEach(r=>map.set(String(r.id),r));historyRowsCache=[...map.values()].sort((a,b)=>new Date(b.created_at||b.updated_at||0)-new Date(a.created_at||a.updated_at||0));renderHistoryRows();backfillStyle(historyRowsCache).then(()=>{if($('nexa197StyleModal')?.classList.contains('open'))refreshStyle()})})();try{return await historyRefreshPromise}finally{historyRefreshPromise=null}}
async function styleRows(){const p=prof(),c=client();if(!p?.id||!c)throw new Error('Sessão clínica ainda não está pronta.');let r=await c.from('style_examples').select('*').eq('user_id',p.id).order('updated_at',{ascending:false});if(r.error)r=await c.from('style_examples').select('id,title,fields,created_at,updated_at').eq('user_id',p.id).order('updated_at',{ascending:false});if(r.error)throw r.error;return r.data||[]}
function ensureStyle(){let root=$('nexa197StyleModal');if(root)return root;root=document.createElement('div');root.id='nexa197StyleModal';root.innerHTML=`<div class="n197-dialog"><div class="n197-top"><div><h2>Meu estilo</h2><p class="n197-status">Exemplos derivados das suas revisões para reproduzir sua forma de escrever.</p></div><button class="n197-btn" id="n197Close">Fechar</button></div><div class="n197-tools"><button class="n197-btn" id="n197StyleRefresh">Atualizar</button><button class="n197-btn" id="n197Add">+ Adicionar exemplo</button><label style="display:flex;align-items:center;gap:7px;font-size:11px"><input id="n197Use" type="checkbox" style="width:auto" checked> Usar meu estilo nas próximas consultas</label></div><div class="n197-status" id="n197StyleStatus"></div><div id="n197StyleList"></div><div class="n197-form" id="n197Form"><label>Nome</label><input id="n197Title"><div class="n197-grid"><div><label>Queixa principal</label><textarea id="n197Chief"></textarea></div><div><label>HDA</label><textarea id="n197Hda"></textarea></div></div><div class="n197-tools"><button class="n197-btn" id="n197Save">Salvar exemplo</button><button class="n197-btn" id="n197Cancel">Cancelar</button></div></div></div>`;document.body.appendChild(root);$('n197Close').onclick=()=>root.classList.remove('open');$('n197StyleRefresh').onclick=refreshStyle;$('n197Add').onclick=()=>$('n197Form').classList.add('open');$('n197Cancel').onclick=()=>$('n197Form').classList.remove('open');$('n197Use').onchange=e=>{const n=$('useExamples');if(n)n.checked=e.target.checked};$('n197Save').onclick=saveStyle;root.addEventListener('click',e=>{if(e.target===root)root.classList.remove('open')});return root}
async function saveStyle(){const p=prof(),c=client();const fields={queixa_principal:$('n197Chief').value.trim(),hda:$('n197Hda').value.trim()};if(!p?.id||!c)return toast('Sessão indisponível.',true);if(!meaningful(fields))return toast('Preencha pelo menos um campo.',true);const now=new Date().toISOString(),payload={id:crypto.randomUUID(),user_id:p.id,title:$('n197Title').value.trim()||null,fields,updated_at:now};let r=await c.from('style_examples').insert({...payload,source_type:'manual',style_quality:'neutral'});if(r.error)r=await c.from('style_examples').insert(payload);if(r.error)return toast(r.error.message||'Falha ao salvar exemplo.',true);$('n197Form').classList.remove('open');$('n197Title').value=$('n197Chief').value=$('n197Hda').value='';toast('Exemplo salvo.');refreshStyle()}
async function refreshStyle(){ensureStyle();const st=$('n197StyleStatus'),list=$('n197StyleList');st.textContent='Atualizando…';try{const h=await dbRows().catch(()=>[]);await backfillStyle(h);const rows=await styleRows();st.textContent=`${rows.length} exemplo${rows.length===1?'':'s'} de estilo`;list.replaceChildren();if(!rows.length){list.innerHTML='<div class="n197-empty">Ainda não há exemplos próprios. Use “Salvar no meu estilo” quando quiser transformar uma revisão em referência de escrita.</div>';return}for(const r of rows){const f=r.fields||{},a=document.createElement('article');a.className='n197-style-item';a.innerHTML=`<strong>${esc(r.title||'Revisão clínica')}</strong><div class="n197-meta">${esc(new Date(r.updated_at||r.created_at||Date.now()).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}))}</div><p>${esc([f.queixa_principal,f.hda].filter(Boolean).join('\n\n').slice(0,420))}</p>`;list.appendChild(a)}}catch(e){st.textContent=`Falha ao carregar Meu estilo: ${e.message||'erro'}`}}
function openStyle(){const root=ensureStyle();const native=$('useExamples');$('n197Use').checked=native?native.checked:true;root.classList.add('open');refreshStyle()}
function rename(){qa('button').forEach(b=>{if(/^Modelos$/i.test((b.textContent||'').trim()))b.textContent='Meu estilo'})}
document.addEventListener('click',e=>{if(bypass||busy)return;const clear=e.target?.closest?.(CLEAR_SEL);if(clear&&meaningful(fieldsNow())){e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();finalize(clear);return}const b=e.target?.closest?.('button');if(b&&(/^(Modelos|Meu estilo)$/i.test((b.textContent||'').trim())||b.id==='workspaceModelsTab'||b.id==='workspaceExamplesTab')){e.preventDefault();e.stopPropagation();openStyle();return}if(e.target?.closest?.('[data-go="history"],.nexa-session-tab[data-stage="history"],#nexaMobileBottomNav [data-mobile-stage="history"]'))setTimeout(()=>refreshHistory(true),70)},true);
addEventListener('online',()=>{retryAudit();syncLocalPending();if(historyVisible())refreshHistory(true)});
installCss();rename();importNativeMemory();setTimeout(rename,500);setTimeout(()=>{if(historyVisible())refreshHistory(true);retryAudit()},900);
window.nexaFinalizeCaseSafely197=()=>finalize($('#resetBtn')||$('#nfClear')||$('#nfTopClear'));
window.nexaRefreshHistory197=()=>refreshHistory(true);window.nexaOpenMyStyle197=openStyle;window.nexaRetryAudit197=retryAudit;window.nexaHistoryStoreS94={purgeLegacyPlaintext,hydrate,mirrorRows,queueAudit,rowsSync,sealedMode:n=>sealedMode(n),keyOf:key};
window.__NEXA_HISTORY_STYLE_AUDIT_V18_9_7_DIAGNOSTIC__={durableHistory:true,localMirror:true,styleBackfill:true,auditQueue:true,directPersistence:true};
})();
