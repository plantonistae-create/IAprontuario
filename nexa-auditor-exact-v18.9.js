/* NEXA v18.9 · exact professional auditor workspace + mobile drawer fix · 2026-09-05 */
(()=>{
'use strict';
if(window.__NEXA_AUDITOR_EXACT_V18_9__)return;
window.__NEXA_AUDITOR_EXACT_V18_9__=true;
const $=id=>document.getElementById(id),q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DOC=['queixa_principal','hda','antecedentes','comorbidades','medicacoes','alergias','exame_fisico','hipotese_diagnostica','conduta','orientacoes_alta'];
const LABEL={queixa_principal:'Queixa principal',hda:'História da doença atual',antecedentes:'Antecedentes',comorbidades:'Comorbidades',medicacoes:'Medicações',alergias:'Alergias',exame_fisico:'Exame físico',hipotese_diagnostica:'Hipótese diagnóstica',cid_medico_final:'CID final',conduta:'Conduta e plano',orientacoes_alta:'Orientações de alta',exames_sugeridos:'Exames',prescricao:'Prescrição'};
let radarReadiness=null,radarReviews=new Map();let learningMetrics=null;let rows=[],summary=null,dashboard=null,current=null,filter='all',search='',tab='documentacao',activeView='panel',periodDays=0;
let financePanel=null,financeEpoch=0,financeSessionOwner='',financeAuthSubscription=null;
function privileged(){try{const guard=window.nexaAuditFunctionalGuard18916;if(guard){if(!guard.capabilitiesReady)return false;const p=guard.profile||{};return !!(p.is_admin||p.is_reviewer)}const p=window.currentProf||null;return !!(p?.is_admin||p?.is_reviewer)}catch{return false}}
function financeOwner(){
 const guard=window.nexaAuditFunctionalGuard18916;
 const p=guard?.profile;
 try {
  const runtime=window.nexaClinicalRuntime18121;
  return guard?.capabilitiesReady&&p?.is_admin===true&&p.access_status==='active'&&
   p.id&&runtime?.getProfile?.()?.id===p.id?p.id:'';
 } catch { return ''; }
}
function resetFinance(){
 financeEpoch++;
 financeSessionOwner='';
 financeAuthSubscription?.unsubscribe?.();
 financeAuthSubscription=null;
 financePanel?.destroy();
 financePanel=null;
 const area=$('nexaEfficiencyPanel');
 if(area){area.hidden=true;area.replaceChildren()}
 const content=$('axContent'),searchBox=$('axSearch');
 if(content)content.hidden=false;
 if(searchBox)searchBox.hidden=false;
}
function syncFinanceAccess(){
 const owner=financeOwner(),root=$('nexaAuditExact');
 qa('#nexaAuditExact [data-ax-view="efficiency"]').forEach(b=>{b.hidden=!owner});
 root?.classList.toggle('ax-finance-enabled',!!owner);
 if(financeSessionOwner&&financeSessionOwner!==owner){
  resetFinance();
  if(activeView==='efficiency'){activeView='panel';activeNav();renderPanel()}
 }
}
async function openFinance(){
 resetFinance();
 const owner=financeOwner();
 if(!owner)return;
 const root=$('nexaAuditExact'),area=$('nexaEfficiencyPanel');
 if(!root?.classList.contains('open')||!area)return;
 financeSessionOwner=owner;
 activeView='efficiency';
 activeNav();
 $('axContent').hidden=true;
 $('axSearch').hidden=true;
 area.hidden=false;
 const epoch=financeEpoch;
 const stillActive=()=>financeEpoch===epoch&&financeOwner()===owner&&root.classList.contains('open');
 const runtime=window.nexaClinicalRuntime18121;
 const subscription=runtime?.client?.auth?.onAuthStateChange?.((event,session)=>{
  if(event==='SIGNED_OUT'||session?.user?.id&&session.user.id!==owner){
   resetFinance();
   activeView='panel';
   activeNav();
   renderPanel();
  }
 });
 financeAuthSubscription=subscription?.data?.subscription??null;
 const progress=document.createElement('p');
 progress.setAttribute('role','status');
 progress.textContent='Carregando a Central de Custos…';
 area.append(progress);
 try {
  const {ensureEfficiencyStyle,mountEfficiency,efficiencyRequest}=await import('./nexa-efficiency-panel.mjs?v=20261203');
  if(!stillActive())return;
  ensureEfficiencyStyle();
  financePanel=mountEfficiency(area,{canRead:stillActive,request:efficiencyRequest(runtime,financeOwner)});
 } catch {
  if(stillActive())progress.textContent='A Central de Custos está indisponível neste ambiente.';
 }
}
function statusClass(s){return ['approved','corrected','discarded'].includes(s)?s:'pending'}
function statusText(s){return s==='approved'?'Aprovado':s==='corrected'?'Corrigido':s==='discarded'?'Descartado':'Pendente'}
function field(c,k){return c?.deidentified_fields?.[k]??''}
function title(c){return String(field(c,'hipotese_diagnostica')||field(c,'queixa_principal')||'Atendimento clínico').replace(/\s+/g,' ').slice(0,58)}
function date(v){try{return new Date(v).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}catch{return'—'}}
function coverage(c){const keys=['queixa_principal','hda','antecedentes','comorbidades','exame_fisico','hipotese_diagnostica','conduta'];return Math.round(keys.filter(k=>String(field(c,k)).trim()).length/keys.length*100)}
function mode(c){return String(c?.deidentified_core_context?.case_mode||c?.core_context?.case_mode||c?.deidentified_fields?.case_mode||'PS').toUpperCase().startsWith('AMB')?'Amb.':'PS'}
async function rpc(name,args){const bridge=window.sb?.rpc?window.sb:(typeof sb!=='undefined'&&sb?sb:null);if(!bridge?.rpc)throw new Error('Sessão do NEXA Core indisponível.');const {data,error}=await bridge.rpc(name,args);if(error)throw error;return data}
function missingRpc(error){const s=String(error?.code||'')+' '+String(error?.message||error||'');return /PGRST202|42883|function .* does not exist|could not find the function/i.test(s)}
async function auditQueueRpc(args){try{return await rpc('get_audit_queue_v2',args)}catch(error){if(!missingRpc(error))throw error;return rpc('get_audit_queue',{queue_status:args?.queue_status??null})}}
async function loadAuditRows(fromAt){
 const result=[],seen=new Set();const pageSize=200;
 for(let page=0;page<50;page++){
  const batch=await auditQueueRpc({queue_status:null,from_at:fromAt,to_at:null,
   search_text:null,limit_count:pageSize,offset_count:page*pageSize});
  if(!Array.isArray(batch))throw Error('INVALID_AUDIT_QUEUE_RESPONSE');
  let added=0;
  for(const row of batch){
   const id=String(row?.id||'');if(!id||seen.has(id))continue;
   seen.add(id);result.push(row);added++;
  }
  const total=Number(batch[0]?.total_count||0);
  if(added===0&&batch.length===pageSize)throw Error('AUDIT_QUEUE_PAGINATION_UNAVAILABLE');
  if(batch.length<pageSize||(total>0&&result.length>=total))return result;
 }
 throw Error('AUDIT_QUEUE_LIMIT_REACHED: refine o período ou a pesquisa; a fila não será apresentada como completa.');
}
function installStyle(){if($('nexaAuditorExactStyle'))return;const s=document.createElement('style');s.id='nexaAuditorExactStyle';s.textContent=`
:root{--ax-bg:#061623;--ax-side:#061522;--ax-panel:#0b2130;--ax-panel2:#0e293a;--ax-line:#17394a;--ax-text:#eef8fb;--ax-muted:#8ea6b5;--ax-teal:#1ad9bc;--ax-cyan:#23a8cf;--ax-green:#1ec58e;--ax-red:#ff5872;--ax-orange:#f5a43e;--ax-blue:#4b8cff;--ax-shadow:0 16px 40px rgba(0,0,0,.24)}
#nexaAuditExact [data-ax-view="efficiency"][hidden],#nexaAuditExact #axSearch[hidden],#nexaAuditExact #axContent[hidden]{display:none!important}
@media(max-width:900px){#nexaAuditExact.ax-finance-enabled .ax-mobile-nav{grid-template-columns:repeat(5,minmax(0,1fr))}}
html[data-theme="light"],html[data-nexa-theme="light"]{--ax-bg:#eef4f7;--ax-side:#f8fbfd;--ax-panel:#fff;--ax-panel2:#f6f9fb;--ax-line:#d7e3ea;--ax-text:#0b2034;--ax-muted:#6d8392;--ax-shadow:0 12px 30px rgba(20,52,70,.1)}
#nexaAuditExact{position:fixed;inset:0;z-index:65000;background:var(--ax-bg);color:var(--ax-text);display:none;overflow-y:auto;overflow-x:hidden;font:13px/1.45 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}#nexaAuditExact.open{display:block}#nexaAuditExact *{box-sizing:border-box}
.ax-shell{min-height:100%;width:100%;min-width:0;display:flex}.ax-side{width:220px;flex:0 0 220px;background:var(--ax-side);border-right:1px solid var(--ax-line);padding:18px 12px 86px;position:sticky;top:0;height:100vh;overflow:hidden}.ax-brand{display:flex;align-items:baseline;gap:5px;padding:2px 10px 22px}.ax-brand b{font-size:23px;color:var(--ax-teal);letter-spacing:.03em}.ax-brand span{font-size:9px;font-weight:900}.ax-mode{display:flex;align-items:center;gap:8px;color:#4ee0bb;font-weight:800;padding:10px;border-radius:8px;background:rgba(26,217,188,.06);margin-bottom:12px}.ax-nav{display:grid;gap:4px;min-width:0}.ax-nav button{width:100%;height:39px;border:0;background:transparent;color:var(--ax-muted);border-radius:8px;text-align:left;padding:0 11px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ax-nav button:hover{background:color-mix(in srgb,var(--ax-teal) 8%,var(--ax-panel2));color:var(--ax-text)}.ax-nav button.active{background:#0b2c3d;color:#fff;box-shadow:inset 3px 0 0 var(--ax-teal)}.ax-nav button:focus-visible,#axBackMedical192:focus-visible,#axBackMedicalTop192:focus-visible,.ax-filter:focus-visible,.ax-reviewbtn:focus-visible,.ax-range:focus-visible,.ax-search:focus-visible{outline:2px solid var(--ax-cyan);outline-offset:2px}.ax-user{position:absolute;left:12px;right:12px;bottom:14px;border-top:1px solid var(--ax-line);padding-top:12px;color:var(--ax-muted);font-size:10px}.ax-user b{display:block;color:var(--ax-text);font-size:11px}.ax-user button{width:100%;min-height:34px;margin-top:9px;border:1px solid var(--ax-line);border-radius:7px;background:var(--ax-panel);color:var(--ax-text);font-size:9.5px;font-weight:850;cursor:pointer}
.ax-main{flex:1 1 0%;min-width:0;max-width:100%;overflow-x:hidden}.ax-topbar{height:48px;border-bottom:1px solid var(--ax-line);display:flex;align-items:center;gap:8px;padding:0 clamp(14px,2vw,28px);position:sticky;top:0;background:color-mix(in srgb,var(--ax-bg) 96%,transparent);backdrop-filter:blur(12px);z-index:6}.ax-back-medical-top{height:34px;flex:0 0 auto;border:1px solid color-mix(in srgb,var(--ax-teal) 55%,var(--ax-line));background:color-mix(in srgb,var(--ax-teal) 12%,var(--ax-panel));color:var(--ax-text);border-radius:8px;padding:0 11px;font-size:10px;font-weight:900;cursor:pointer}.ax-back-medical-top:hover{background:color-mix(in srgb,var(--ax-teal) 20%,var(--ax-panel))}.ax-search{width:min(360px,42vw);max-width:100%;height:32px;border:1px solid var(--ax-line);background:var(--ax-panel);color:var(--ax-text);border-radius:7px;padding:0 10px}.ax-content{width:100%;max-width:none;margin:0;padding:18px clamp(14px,2vw,28px) 32px;min-width:0}.ax-head{display:flex;align-items:flex-start;gap:12px;min-width:0;flex-wrap:wrap}.ax-head>div{min-width:0}.ax-head h1{margin:0;font-size:21px}.ax-head p{margin:3px 0 0;color:var(--ax-muted);font-size:10px}.ax-range{margin-left:auto;height:34px;border:1px solid var(--ax-line);background:var(--ax-panel);color:var(--ax-text);border-radius:7px;padding:0 10px;font-weight:800;flex:0 0 auto}.ax-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:13px}.ax-kpi{background:var(--ax-panel);border:1px solid var(--ax-line);border-radius:9px;padding:12px;min-height:92px;height:100%;box-shadow:var(--ax-shadow)}.ax-kpi small{display:block;color:var(--ax-muted);font-weight:800}.ax-kpi strong{display:block;font-size:26px;margin:8px 0 2px}.ax-kpi em{font-style:normal;font-size:9px}.ax-green{color:#46e3b2}.ax-red{color:#ff7b8d}.ax-blue{color:#7ab5ff}.ax-orange{color:#ffc26b}.ax-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px;align-items:stretch}.ax-grid>.ax-card{min-width:0;height:100%}.ax-card{background:var(--ax-panel);border:1px solid var(--ax-line);border-radius:9px;padding:12px;box-shadow:var(--ax-shadow);min-width:0}.ax-card h3{font-size:10px;margin:0 0 10px}.ax-ring{width:96px;height:96px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--ax-teal) calc(var(--p)*1%),var(--ax-panel2) 0);margin:auto}.ax-ring:after{content:attr(data-v);width:70px;height:70px;border-radius:50%;display:grid;place-items:center;background:var(--ax-panel);font-size:19px;font-weight:900}.ax-list{display:grid;gap:8px}.ax-list div{display:grid;grid-template-columns:minmax(0,1fr) 30px;gap:8px;font-size:9.5px}.ax-bar{height:6px;background:var(--ax-panel2);border-radius:99px;overflow:hidden}.ax-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--ax-cyan),var(--ax-teal))}.ax-queue{margin-top:14px;min-width:0}.ax-queue-head{display:flex;align-items:center;gap:8px;margin-bottom:9px;flex-wrap:wrap;min-width:0}.ax-queue-head h2{font-size:17px;margin:0}.ax-filters{display:flex;gap:5px;flex-wrap:nowrap;overflow-x:auto;max-width:100%;min-width:0;padding:2px 1px 3px;scrollbar-width:thin}.ax-filter{height:29px;flex:0 0 auto;border:1px solid var(--ax-line);background:var(--ax-panel);color:var(--ax-muted);border-radius:999px;padding:0 10px;font-size:9px;font-weight:850}.ax-filter.active{background:#1b5a70;color:#fff;border-color:#1b5a70}.ax-table{width:100%;max-width:100%;border:1px solid var(--ax-line);border-radius:9px;overflow-x:auto;overflow-y:hidden;background:var(--ax-panel);-webkit-overflow-scrolling:touch;scrollbar-gutter:stable}.ax-row{display:grid;grid-template-columns:72px 104px 54px minmax(165px,1.35fr) minmax(150px,1.2fr) 58px 86px 84px;gap:8px;align-items:center;padding:9px 10px;border-bottom:1px solid var(--ax-line);min-height:45px;min-width:900px;font-size:9.5px}.ax-row>div{min-width:0}.ax-row>div:nth-child(4),.ax-row>div:nth-child(5){white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ax-row.head{background:var(--ax-panel2);font-size:8.5px;color:var(--ax-muted);font-weight:900;text-transform:uppercase}.ax-row:last-child{border-bottom:0}.ax-status{display:inline-flex;max-width:100%;padding:4px 7px;border-radius:999px;font-size:8.5px;font-weight:900;white-space:nowrap}.ax-status.pending{background:rgba(255,88,114,.16);color:#ff8999}.ax-status.approved{background:rgba(30,197,142,.15);color:#55e5b4}.ax-status.corrected{background:rgba(75,140,255,.15);color:#86b8ff}.ax-status.discarded{background:rgba(255,88,114,.1);color:#ff8999}.ax-reviewbtn{height:29px;min-width:72px;width:100%;border:1px solid #37667d;background:#10364a;color:#fff;border-radius:6px;font-weight:850;font-size:9px}
#axReview{display:none;position:fixed;inset:0;z-index:66000;background:var(--ax-bg);overflow:auto}#axReview.open{display:block}.ax-rhead{position:sticky;top:0;background:var(--ax-bg);border-bottom:1px solid var(--ax-line);z-index:7}.ax-rbar{height:52px;display:flex;align-items:center;padding:0 16px;gap:10px}.ax-back{height:34px;border:1px solid var(--ax-line);background:var(--ax-panel);color:var(--ax-text);border-radius:7px;padding:0 10px}.ax-rtitle{font-size:18px;font-weight:900}.ax-rmeta{font-size:9px;color:var(--ax-muted)}.ax-rnav{margin-left:auto;display:flex;gap:6px}.ax-rnav button{height:33px;border:1px solid var(--ax-line);background:var(--ax-panel);color:var(--ax-text);border-radius:7px;padding:0 10px;font-size:9px;font-weight:800}.ax-tabs{display:flex;gap:18px;padding:0 16px;overflow:auto}.ax-tabs button{height:36px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--ax-muted);font-size:9px;font-weight:850;white-space:nowrap}.ax-tabs button.active{color:var(--ax-text);border-color:var(--ax-teal)}.ax-rbody{padding:12px 16px 76px;display:grid;grid-template-columns:1fr 1fr;gap:10px;max-width:1450px;margin:auto}.ax-pane{background:var(--ax-panel);border:1px solid var(--ax-line);border-radius:9px;overflow:hidden}.ax-pane>h3{margin:0;padding:10px 12px;background:var(--ax-panel2);font-size:10px}.ax-section{padding:11px 12px;border-bottom:1px solid var(--ax-line)}.ax-section:last-child{border-bottom:0}.ax-section strong{display:block;font-size:9.5px;margin-bottom:6px}.ax-original{white-space:pre-wrap;font-size:10.5px}.ax-actions{display:flex;gap:6px;margin:8px 0}.ax-actions button{height:30px;border-radius:7px;padding:0 10px;font-size:8.5px;font-weight:850}.ax-correctok{border:1px solid #1d7c67;background:#0e4439;color:#60e2bd}.ax-correct{border:1px solid #2c77c8;background:#173f6b;color:#9ac8ff}.ax-problem{border:1px solid #a34150;background:#4b212b;color:#ff9dab}.ax-edit{width:100%;min-height:92px;border:1px solid var(--ax-line);background:var(--ax-panel2);color:var(--ax-text);border-radius:7px;padding:9px;resize:vertical}.ax-diff{font-size:9px;background:var(--ax-panel2);border-radius:7px;padding:9px}.ax-diff del{color:#ff7f91}.ax-diff ins{color:#59e2b5;text-decoration:none}.ax-decision{position:fixed;left:220px;right:0;bottom:0;z-index:8;background:var(--ax-bg);border-top:1px solid var(--ax-line);display:flex;justify-content:flex-end;gap:8px;padding:8px 16px}.ax-decision button{height:38px;border-radius:7px;padding:0 13px;font-size:9.5px;font-weight:900}.ax-return{border:1px solid var(--ax-line);background:var(--ax-panel);color:var(--ax-text)}.ax-discard{border:1px solid #8b3b4b;background:#351c24;color:#ff92a1}.ax-bluebtn{border:1px solid #2e76d7;background:#1459bf;color:#fff}.ax-greenbtn{border:1px solid #168768;background:#0f9a76;color:#fff}.ax-success{min-height:70vh;display:grid;place-items:center;text-align:center}.ax-success .circle{width:86px;height:86px;border-radius:50%;display:grid;place-items:center;margin:auto;background:rgba(26,217,188,.12);border:2px solid var(--ax-teal);font-size:42px;color:var(--ax-teal)}.ax-mobile-nav{display:none}
@media(max-width:1180px) and (min-width:901px){
 .ax-content{padding-left:14px;padding-right:14px}
 .ax-topbar{padding-left:14px;padding-right:14px}
 .ax-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
 .ax-grid>.ax-card:last-child{grid-column:1/-1}
 .ax-row{min-width:880px}
}
@media(max-width:900px){
 #nexaMobileDrawer{top:calc(116px + env(safe-area-inset-top,0px))!important;bottom:calc(70px + env(safe-area-inset-bottom,0px))!important;height:auto!important;max-height:none!important;z-index:32000!important;padding-top:12px!important}
 #nexaMobileDrawerOverlay{top:calc(116px + env(safe-area-inset-top,0px))!important;bottom:calc(70px + env(safe-area-inset-bottom,0px))!important;z-index:31000!important}
 #nexaMobileHeader{z-index:33000!important}#nexaMobileBottomNav{z-index:33000!important}
 .ax-side{display:none}.ax-main{flex:1 1 auto;width:100%;max-width:100%;overflow-x:hidden}.ax-topbar{height:auto;min-height:56px;padding:max(8px,env(safe-area-inset-top,0px)) 10px 8px;gap:8px;flex-wrap:wrap}.ax-back-medical-top{order:0;height:38px;font-size:11px}.ax-search{order:1;flex:1 1 180px;width:auto;max-width:none}.ax-content{width:100%;max-width:100%;padding:12px 10px 82px}.ax-head{display:block}.ax-range{display:none}.ax-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.ax-grid{display:grid;grid-template-columns:1fr}.ax-grid>.ax-card:last-child{grid-column:auto}.ax-queue-head{display:block}.ax-filters{margin-top:8px;overflow-x:auto;overflow-y:hidden;flex-wrap:nowrap;width:100%;max-width:100%}.ax-table{width:100%;max-width:100%;border:0;background:transparent;display:grid;gap:8px;overflow:visible;scrollbar-gutter:auto}.ax-row.head{display:none}.ax-row{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:'case status' 'title action';gap:5px;background:var(--ax-panel);border:1px solid var(--ax-line);border-radius:9px;padding:10px;min-width:0;width:100%;max-width:100%}.ax-row>div:nth-child(1){grid-area:case;font-weight:900}.ax-row>div:nth-child(4),.ax-row>div:nth-child(5){grid-area:title}.ax-row>div:nth-child(7){grid-area:status}.ax-row>div:nth-child(8){grid-area:action}.ax-row>div:nth-child(2),.ax-row>div:nth-child(3),.ax-row>div:nth-child(5),.ax-row>div:nth-child(6){display:none}.ax-reviewbtn{min-width:82px}.ax-mobile-nav{display:grid;position:fixed;left:0;right:0;bottom:0;z-index:67000;grid-template-columns:repeat(4,1fr);background:#071724;border-top:1px solid var(--ax-line);padding:7px 6px calc(7px + env(safe-area-inset-bottom,0px))}.ax-mobile-nav button{height:46px;border:0;background:transparent;color:#8da6b5;font-size:9px;font-weight:800}.ax-mobile-nav button.active{color:var(--ax-teal)}
 .ax-rbody{grid-template-columns:1fr;padding:10px 10px calc(142px + env(safe-area-inset-bottom,0px))}.ax-rnav{display:none}.ax-tabs{gap:10px;padding:0 10px}.ax-decision{left:0;bottom:calc(56px + env(safe-area-inset-bottom,0px));z-index:66510;padding:7px;display:grid;grid-template-columns:repeat(3,1fr)}.ax-decision .ax-return{display:none}.ax-decision button{padding:0 4px;font-size:8.5px}.ax-pane.review-right{display:block}.ax-mobile-review-nav{display:grid;position:fixed;left:0;right:0;bottom:0;z-index:66500;grid-template-columns:repeat(4,1fr);background:#071724;border-top:1px solid var(--ax-line);padding:7px 4px calc(7px + env(safe-area-inset-bottom,0px))}.ax-mobile-review-nav button{height:42px;border:0;background:transparent;color:#8da6b5;font-size:9px;font-weight:800}.ax-mobile-review-nav button.active{color:var(--ax-teal)}
}
`;
document.head.appendChild(s)}
function ensure(){if($('nexaAuditExact'))return;const root=document.createElement('section');root.id='nexaAuditExact';root.innerHTML=`<div class="ax-shell"><aside class="ax-side"><div class="ax-brand"><b>NEXA</b><span>CLINICAL</span></div><div class="ax-mode">🛡 Modo Auditor</div><nav class="ax-nav"><button class="active" data-ax-view="panel">⌂ Painel</button><button data-ax-view="queue">☷ Fila de casos</button><button data-ax-view="audited">✓ Auditados</button><button type="button" data-ax-view="efficiency" hidden>Custos e Consumo</button><button data-ax-view="stats">▥ Estatísticas</button><button data-ax-view="learn">◇ Aprendizado</button><button data-ax-view="protocols">▣ Protocolos</button><button data-ax-view="users">♙ Usuários</button><button data-ax-view="config">⚙ Configurações</button></nav><div class="ax-user"><b>Auditor</b>Administrador<button type="button" id="axBackMedical192">Usar como médico</button></div></aside><div class="ax-main" role="main"><div class="ax-topbar"><button type="button" class="ax-back-medical-top" id="axBackMedicalTop192">← Modo médico</button><input id="axSearch" class="ax-search" placeholder="⌕  Buscar casos, CID, palavras-chave..."></div><div class="ax-content" id="axContent"></div><section class="nexa-efficiency" id="nexaEfficiencyPanel" hidden></section></div></div><nav class="ax-mobile-nav"><button class="active" data-ax-view="panel">⌂<br>Painel</button><button data-ax-view="queue">☷<br>Fila</button><button data-ax-view="audited">✓<br>Auditados</button><button data-ax-view="stats">▥<br>Estatísticas</button><button type="button" data-ax-view="efficiency" aria-label="Custos e Consumo" hidden>$<br>Custos</button></nav>`;document.body.appendChild(root);root.addEventListener('click',click);root.addEventListener('change',change);$('axSearch').addEventListener('input',e=>{search=e.target.value.trim().toLowerCase();render()});ensureReview()}
window.addEventListener('nexa:audit-capabilities',syncFinanceAccess);
window.addEventListener('storage',syncFinanceAccess);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncFinanceAccess()});
function ensureReview(){if($('axReview'))return;const r=document.createElement('section');r.id='axReview';r.innerHTML=`<div class="ax-rhead"><div class="ax-rbar"><button class="ax-back" data-ax-back>←</button><div><div class="ax-rtitle" id="axRTitle">Revisão de caso</div><div class="ax-rmeta" id="axRMeta"></div></div><div class="ax-rnav"><button>‹</button><button>›</button><button data-ax-back>↶ Voltar para a lista</button></div></div><div class="ax-tabs">${['documentacao','hipotese','conduta','radar','comparacao','historico'].map((x,i)=>`<button class="${i?'':'active'}" data-ax-tab="${x}">${x[0].toUpperCase()+x.slice(1)}</button>`).join('')}</div></div><div class="ax-rbody" id="axRBody"></div><div class="ax-decision"><button class="ax-return" data-ax-back>↶ Devolver para revisão</button><button class="ax-discard" data-ax-decision="discarded">⌫ Descartar do aprendizado</button><button class="ax-bluebtn" data-ax-decision="corrected">✓ Aprovar com correções</button><button class="ax-greenbtn" data-ax-decision="approved">✓ Aprovar sem alteração</button></div><nav class="ax-mobile-review-nav"><button class="active" data-ax-tab="documentacao">▣<br>Caso</button><button data-ax-tab="comparacao">⇄<br>Comparar</button><button data-ax-tab="radar">◎<br>Radar</button><button data-ax-tab="decisao">✓<br>Decisão</button></nav>`;document.body.appendChild(r);r.addEventListener('click',reviewClick);r.addEventListener('input',e=>{if(!current)return;if(e.target.matches('[data-ax-field]')){current._edited=current._edited||{...(current.deidentified_fields||{})};current._edited[e.target.dataset.axField]=e.target.value}if(e.target.id==='axNote')current._note=e.target.value});r.addEventListener('change',e=>{if(!current)return;if(e.target.matches('[data-radar-question-verdict],[data-radar-question-reason]')){radarQuestionUpdate(e.target);return}if(e.target.id==='axRadarReviewedV3'){current._radarReview.review_state=e.target.checked?'reviewed':'not_reviewed';try{const d=current._radarReview;window.NexaCoreRadarReviewV3.buildPayload(current,d.review_state,d.labels,d.revision,d.question_reviews,d.missing_questions)}catch(err){current._radarReview.review_state='not_reviewed';e.target.checked=false;radarMessage(String(err.message));return}renderReview('radar')}})}
async function load(view=activeView){ensure();if(view==='efficiency')return openFinance();resetFinance();activeView=view||activeView;$('axContent').innerHTML='<div class="ax-card">Carregando Auditoria…</div>';try{const fromAt=periodDays>0?new Date(Date.now()-periodDays*864e5).toISOString():null;const qv=await loadAuditRows(fromAt);const [dres,sres,lres,rrres,readyres]=await Promise.allSettled([
  rpc('get_audit_dashboard',{period_days:periodDays}),
  rpc('get_core_dataset_summary'),
  rpc('get_nexa_audit_learning_metrics'),
  rpc('get_nexa_radar_reviews_v4'),rpc('get_nexa_radar_readiness_v3')
]);radarReviews=rrres.status==='fulfilled'?new Map((rrres.value||[]).map(x=>[x.audit_case_id,x])):new Map();radarReadiness=readyres.status==='fulfilled'?readyres.value:null;rows=[...(qv||[])];dashboard=dres.status==='fulfilled'?(Array.isArray(dres.value)?dres.value[0]:dres.value):null;summary=sres.status==='fulfilled'?(Array.isArray(sres.value)?sres.value[0]:sres.value):null;learningMetrics=lres.status==='fulfilled'?lres.value:null;window.__NEXA_AUDIT_METRIC_ERRORS__={dashboard:dres.status==='rejected'?String(dres.reason?.message||dres.reason):'',core:sres.status==='rejected'?String(sres.reason?.message||sres.reason):''};render()}catch(e){$('axContent').innerHTML=`<div class="ax-card"><b>Auditoria indisponível</b><p>${esc(e.message)}</p></div>`}}
function counts(){const local={pending:0,approved:0,corrected:0,discarded:0};rows.forEach(r=>local[statusClass(r.status)]++);return dashboard?{pending:Number(dashboard.pending||0),approved:Number(dashboard.approved||0),corrected:Number(dashboard.corrected||0),discarded:Number(dashboard.discarded||0)}:local}
function filtered(source=rows){return source.filter(r=>{if(filter!=='all'&&statusClass(r.status)!==filter)return false;if(!search)return true;return (JSON.stringify(r.deidentified_fields||{})+' '+JSON.stringify(r.deidentified_core_context||{})+' '+r.id).toLowerCase().includes(search)})}
function completedRows(){return rows.filter(r=>['approved','corrected','discarded'].includes(statusClass(r.status)))}
function correctionStats(){const m=new Map();for(const r of rows.filter(x=>statusClass(x.status)==='corrected')){const stored=r.audit_changes&&typeof r.audit_changes==='object'?Object.keys(r.audit_changes):[];if(stored.length){stored.forEach(k=>m.set(k,(m.get(k)||0)+1));continue}const a=r.deidentified_fields||{},b=r.reviewed_fields||{};for(const k of new Set([...Object.keys(a),...Object.keys(b)])){if(JSON.stringify(a[k]??null)!==JSON.stringify(b[k]??null))m.set(k,(m.get(k)||0)+1)}}return[...m.entries()].sort((a,b)=>b[1]-a[1])}
function normalizeCid(raw){
 const text=typeof raw==='string'?raw:raw&&typeof raw==='object'?JSON.stringify(raw):String(raw??'');
 const match=text.toUpperCase().match(/\b([A-Z][0-9]{2})(?:\.?([0-9A-Z]{1,4}))?\b/);
 return match?match[1]+(match[2]?'.'+match[2]:''):'';
}
function cidStats(){
 const counts=new Map();
 for(const item of rows){
  if(!['approved','corrected'].includes(statusClass(item.status)))continue;
  const sources=[item.reviewed_fields,item.deidentified_core_context?.learning_layers?.physician_final?.fields,item.deidentified_fields];
  let cid='';
  for(const fields of sources){
   if(!fields||typeof fields!=='object')continue;
   for(const key of ['cid_medico_final','cid_final','cid','cid10','codigo_cid','cid_10','hipotese_diagnostica','diagnostico']){
    if(!Object.prototype.hasOwnProperty.call(fields,key))continue;
    cid=normalizeCid(fields[key]);
    if(cid)break;
   }
   if(cid)break;
  }
  if(cid)counts.set(cid,(counts.get(cid)||0)+1);
 }
 return [...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
}
function activeNav(){qa('#nexaAuditExact [data-ax-view]').forEach(b=>{const active=b.dataset.axView===activeView;b.classList.toggle('active',active);if(b.dataset.axView==='efficiency'){if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')}})}
function queueTable(list){
 return `<div class="ax-table"><div class="ax-row head"><div>ID</div><div>Data/Hora</div><div>Modo</div><div>Queixa principal</div><div>Hipótese (IA)</div><div>Radar</div><div>Status</div><div>Ação</div></div>${list.map(r=>`<div class="ax-row"><div>#${esc(String(r.id).slice(0,5))}${Number(r.priority||0)>0?' ★':''}</div><div>${date(r.submitted_at)}</div><div>${mode(r)}</div><div>${esc(String(field(r,'queixa_principal')||title(r)).slice(0,42))}</div><div>${esc(String(r.deidentified_core_context?.learning_layers?.original_ai?.hypothesis||field(r,'hipotese_diagnostica')||'—').slice(0,36))}</div><div>${coverage(r)}%</div><div><span class="ax-status ${statusClass(r.status)}">${statusText(r.status)}</span></div><div><button class="ax-reviewbtn" data-ax-open="${esc(r.id)}">Revisar</button></div></div>`).join('')||'<div class="ax-card">Nenhum caso neste filtro.</div>'}</div>`
}
function rangeControl(){return `<select class="ax-range" id="axRange"><option value="1" ${periodDays===1?'selected':''}>Hoje</option><option value="7" ${periodDays===7?'selected':''}>Últimos 7 dias</option><option value="30" ${periodDays===30?'selected':''}>Últimos 30 dias</option><option value="0" ${periodDays===0?'selected':''}>Todo período</option></select>`}
function renderPanel(){
 const c=counts(),done=c.approved+c.corrected+c.discarded,hasDashboard=!!dashboard,agr=hasDashboard?Number(dashboard.agreement_rate||0):null,quality=hasDashboard?Number(dashboard.documentation_quality||0):null,corr=correctionStats().slice(0,5),list=filtered().slice(0,5),metricError=window.__NEXA_AUDIT_METRIC_ERRORS__?.dashboard||'';
 $('axContent').innerHTML=`<div class="ax-head"><div><h1>Painel de Auditoria</h1><p>Visão geral da qualidade, pendências e desempenho do NEXA.</p></div>${rangeControl()}</div><section class="ax-kpis">${[['Pendentes',c.pending,'ax-red'],['Aprovados',c.approved,'ax-green'],['Corrigidos',c.corrected,'ax-blue'],['Descartados',c.discarded,'']].map(([n,v,cl])=>`<div class="ax-kpi"><small>${n}</small><strong>${v}</strong><em class="${cl}">${n==='Pendentes'?'Fila atual':''}</em></div>`).join('')}</section>${metricError?`<section class="ax-card" style="margin-top:9px"><b>Métricas avançadas indisponíveis</b><p>${esc(metricError)}</p></section>`:''}<section class="ax-grid"><div class="ax-card"><h3>Taxa de concordância</h3>${hasDashboard?`<div class="ax-ring" style="--p:${agr}" data-v="${agr}%"></div>`:'<div class="ax-original">Indisponível</div>'}</div><div class="ax-card"><h3>Qualidade documental</h3>${hasDashboard?`<div class="ax-ring" style="--p:${quality}" data-v="${quality}%"></div>`:'<div class="ax-original">Indisponível</div>'}</div><div class="ax-card"><h3>Resumo operacional</h3><div class="ax-list"><div><span>Total recebido</span><b>${hasDashboard?Number(dashboard.total_received||0):rows.length}</b></div><div><span>Casos concluídos</span><b>${hasDashboard?Number(dashboard.completed||0):done}</b></div><div><span>Pendentes</span><b>${c.pending}</b></div></div></div></section>${corr.length?`<section class="ax-card" style="margin-top:9px"><h3>Campos mais corrigidos</h3><div class="ax-list">${corr.map(([k,v])=>`<div><span>${esc(LABEL[k]||k)}</span><b>${v}</b></div>`).join('')}</div></section>`:''}<section class="ax-queue"><div class="ax-queue-head"><h2>Fila de casos</h2><button class="ax-reviewbtn" data-ax-view="queue">Abrir fila completa</button></div>${queueTable(list)}</section>`;
}
function renderQueue(source=rows,titleText='Fila de casos'){
 const c=counts(),list=filtered(source);$('axContent').innerHTML=`<div class="ax-head"><div><h1>${titleText}</h1><p>${titleText==='Auditados'?'Casos concluídos e preservados para revisão posterior.':'Casos elegíveis sincronizados automaticamente para revisão.'}</p></div>${rangeControl()}</div><section class="ax-queue"><div class="ax-queue-head"><div class="ax-filters">${[['all',`Todos (${source.length})`],['pending',`Pendentes (${c.pending})`],['approved',`Aprovados (${c.approved})`],['corrected',`Corrigidos (${c.corrected})`],['discarded',`Descartados (${c.discarded})`]].map(([v,n])=>`<button class="ax-filter ${filter===v?'active':''}" data-ax-filter="${v}">${n}</button>`).join('')}</div></div>${queueTable(list)}</section>`;
}
function renderStats(){
 const c=counts(),corr=correctionStats(),cids=cidStats(),days=new Map();for(const r of rows){const k=new Date(r.submitted_at).toLocaleDateString('pt-BR');days.set(k,(days.get(k)||0)+1)}
 $('axContent').innerHTML=`<div class="ax-head"><div><h1>Estatísticas</h1><p>Métricas derivadas exclusivamente dos casos no período selecionado.</p></div>${rangeControl()}</div><section class="ax-kpis">${[['Atendimentos',Number(dashboard?.total_received??rows.length),''],['Auditados',Number(dashboard?.completed??(c.approved+c.corrected+c.discarded)),'ax-green'],['Correções',c.corrected,'ax-blue'],['Pendentes',c.pending,'ax-red']].map(([n,v,cl])=>`<div class="ax-kpi"><small>${n}</small><strong>${v}</strong><em class="${cl}"></em></div>`).join('')}</section><section class="ax-grid"><div class="ax-card"><h3>Distribuição por CID dos auditados</h3><div class="ax-list">${cids.length?cids.map(([k,v])=>`<div><span>${esc(k)}</span><b>${v}</b></div>`).join(''):'<span>Sem CID estruturado no período.</span>'}</div></div><div class="ax-card"><h3>Campos corrigidos</h3><div class="ax-list">${corr.length?corr.slice(0,8).map(([k,v])=>`<div><span>${esc(LABEL[k]||k)}</span><b>${v}</b></div>`).join(''):'<span>Sem correções concluídas no período.</span>'}</div></div><div class="ax-card"><h3>Evolução temporal</h3><div class="ax-list">${[...days.entries()].slice(-10).map(([k,v])=>`<div><span>${esc(k)}</span><b>${v}</b></div>`).join('')||'<span>Sem casos no período.</span>'}</div></div></section>`;
}
function renderLearning(){
 const c=counts(),core=summary||{};$('axContent').innerHTML=`<div class="ax-head"><div><h1>Aprendizado</h1><p>Preparação do dataset auditado. Nenhum treinamento de modelo é executado nesta versão.</p></div>${rangeControl()}</div><section class="ax-kpis">${[['Casos auditados',Number(core.total_cases||0),'ax-green'],['Correções acumuladas',c.corrected,'ax-blue'],['Liberados para dataset',Number(learningMetrics?.training_rights_approved||0),'ax-green'],['Descartados',c.discarded,'ax-red']].map(([n,v,cl])=>`<div class="ax-kpi"><small>${n}</small><strong>${v}</strong><em class="${cl}"></em></div>`).join('')}</section><section class="ax-card" style="margin-top:9px"><h3>Prontidão do NEXA Core</h3><div class="ax-list"><div><span>Documentação auditada</span><b>${Number(core.documentation_ready_cases||core.total_cases||0)}</b></div><div><span>Casos úteis para Radar</span><b>${Number(core.radar_ready_cases||0)}</b></div><div><span>Casos com plano clínico auditável</span><b>${Number(core.clinical_plan_ready_cases||0)}</b></div><div><span>Treinamento de modelo</span><b>Não realizado</b></div></div></section>`;
 if(radarReadiness){const box=document.createElement('section');box.className='ax-card';box.style.marginTop='9px';box.innerHTML='<h3>Radar → NEXA Core: piloto supervisionado</h3><p>'+Number(radarReadiness.audited_total||0)+' / 30 casos auditados · faltam '+Number(radarReadiness.remaining_to_pilot||0)+'</p><div class="ax-list"><div><span>Radar revisado manualmente</span><b>'+Number(radarReadiness.radar_reviewed||0)+'</b></div><div><span>Radar aguardando revisão</span><b>'+Number(radarReadiness.radar_not_reviewed||0)+'</b></div><div><span>Treinamento automático</span><b>Desabilitado</b></div></div><p>30 casos = marco de avaliação do piloto; não libera um modelo próprio.</p>';$('axContent').append(box);}
  if(learningMetrics&&window.NexaAuditLearningV2){
   const details=document.createElement('section');details.className='ax-card';details.style.marginTop='10px';
   const heading=document.createElement('h3');heading.textContent='Marcos de auditoria e prontidão dos dados';
   details.append(heading,window.NexaAuditLearningV2.metricsElement(learningMetrics));
   $('axContent').append(details);
 }
 const action=document.createElement('button');action.type='button';action.className='ax-reviewbtn';
 action.style.marginTop='12px';action.textContent='Abrir auditoria guiada e classificação de erros';
 action.addEventListener('click',()=>{close();document.getElementById('navAuditBtn')?.click()});
 $('axContent').append(action);
}
function render(){activeNav();if(activeView==='efficiency')return;if(activeView==='queue')return renderQueue(rows,'Fila de casos');if(activeView==='audited')return renderQueue(completedRows(),'Auditados');if(activeView==='stats')return renderStats();if(activeView==='learn')return renderLearning();return renderPanel()}
function change(e){if(e.target?.id==='axRange'){periodDays=Math.max(0,Number(e.target.value||7));load(activeView)}}
function click(e){if(e.target.closest('#axBackMedical192,#axBackMedicalTop192')){close();const back=$('nexaBackMedicalBtn');if(back)back.click();else $('nexaRoleSwitchBtn')?.click();return}const f=e.target.closest('[data-ax-filter]');if(f){filter=f.dataset.axFilter;render();return}const o=e.target.closest('[data-ax-open]');if(o){openCase(o.dataset.axOpen);return}const v=e.target.closest('[data-ax-view]');if(v){const view=v.dataset.axView;if(view==='efficiency'){if(financeOwner())void openFinance();return}if(['panel','queue','audited','stats','learn'].includes(view)){filter='all';load(view);return}if(view==='protocols'){close();setTimeout(()=>document.getElementById('navProtocolsBtn')?.click(),0);return}if(view==='users'){resetFinance();document.getElementById('navAdminBtn')?.click();return}if(view==='config'){resetFinance();activeView='panel';renderPanel();return}}}

function physicianFields(c){const f=c?.deidentified_core_context?.learning_layers?.physician_final?.fields;return f&&typeof f==='object'&&!Array.isArray(f)?{...(c?.deidentified_fields||{}),...f}:(c?.deidentified_fields||{})}
function originalFields(c){const f=c?.deidentified_core_context?.learning_layers?.original_ai?.fields;return f&&typeof f==='object'&&!Array.isArray(f)&&Object.keys(f).length?f:null}
function coreContext(c){return c?.deidentified_core_context&&typeof c.deidentified_core_context==='object'?c.deidentified_core_context:{}}
function pretty(value){if(value==null||value==='')return'Não informado';if(typeof value==='string')return value;try{return JSON.stringify(value,null,2)}catch{return String(value)}}
function auditClinicalDetails(c){
 const core=coreContext(c),plan=core.clinical_plan&&typeof core.clinical_plan==='object'?core.clinical_plan:{},dest=core.destination&&typeof core.destination==='object'?core.destination:{},protocols=Array.isArray(core.protocol_usage)?core.protocol_usage:[],radar=core.radar_learning&&typeof core.radar_learning==='object'?core.radar_learning:{};
 return{core,plan,dest,protocols,radar}
}
function detailSection(title,value){return `<div class="ax-section"><strong>${esc(title)}</strong><div class="ax-original">${esc(pretty(value))}</div></div>`}
function openCase(id){$('axReviewSuccessV4')?.remove();current=rows.find(r=>String(r.id)===String(id));if(!current)return;const saved=radarReviews.get(current.id);current._radarReview={review_state:saved?.review_state||'not_reviewed',labels:Array.isArray(saved?.labels)?saved.labels.map(x=>({...x})):[],question_reviews:Array.isArray(saved?.question_reviews)?saved.question_reviews.map(x=>({...x})):[],missing_questions:Array.isArray(saved?.missing_questions)?saved.missing_questions.map(x=>({...x})):[],revision:Number(saved?.revision||0)};current._edited={...physicianFields(current)};current._note=current.review_note||'';$('axRTitle').textContent=`Revisão de caso #${String(current.id).slice(0,5).toUpperCase()}`;$('axRMeta').textContent=`${date(current.submitted_at)} · Radar ${coverage(current)}% · ${mode(current)} · ${statusText(current.status)}`;$('axReview').classList.add('open');renderReview('documentacao')}
function renderReview(t){
 if(!current)return;
 tab=t==='decisao'?'documentacao':t;
 qa('[data-ax-tab]').forEach(b=>b.classList.toggle('active',b.dataset.axTab===t||b.dataset.axTab===tab));
 const original=originalFields(current),physician=physicianFields(current),edit=current._edited||{...physician};
 const {plan,dest,protocols,radar}=auditClinicalDetails(current);
 let left='',right='';

 if(tab==='comparacao'){
   left=`<div class="ax-pane"><h3>NEXA ORIGINAL</h3><div class="ax-section"><div class="ax-original">${original?esc(JSON.stringify(original,null,2)):'Não disponível no snapshot legado.'}</div></div></div>`;
   right=`<div class="ax-pane review-right"><h3>VERSÃO FINAL DO MÉDICO / AUDITOR</h3><div class="ax-section"><div class="ax-original">${esc(JSON.stringify(edit,null,2))}</div></div></div>`;
 }else if(tab==='radar'){
   // A deidentified structured HDA is NOT a verbatim transcript.
   // No raw audio or sensitive transcript is added to the audit database.
   const segments=[
     ['queixa_principal','Queixa principal'],
     ['hda','HDA estruturada'],
     ['exame_fisico','Exame físico'],
     ['sinais_vitais','Sinais vitais'],
     ['hipotese_diagnostica','Hipótese diagnóstica'],
     ['conduta','Conduta']
   ];
   const summary=segments.map(([key,label])=>{
     const before=String(physician[key]??''),after=String(edit[key]??before);
     return '<div class="ax-section"><strong>'+esc(label)+(before!==after?' · edição do auditor':'')+
       '</strong><div class="ax-original">'+esc(after||'Não documentado neste snapshot')+'</div></div>';
   }).join('');
   left=`<div class="ax-pane"><h3>CONTEXTO CLÍNICO PARA AVALIAR PERTINÊNCIA</h3>
     <p class="ax-radar-v3-note">Compare as sugestões com o quadro clínico, exame físico, hipótese e conduta. A HDA é estruturada; não representa a transcrição integral da conversa.</p>
     ${summary}
     <details><summary>Rastreamento técnico e alertas do Radar</summary>
       ${detailSection('Queixa reconhecida',radar.chief_complaint||field(current,'queixa_principal'))}
       ${detailSection('Itens e achados',radar.items||[])}
       ${detailSection('Lacunas',radar.missing||[])}
       ${detailSection('Alertas',radar.alerts||[])}
     </details></div>`;
   right=`<div class="ax-pane review-right"><h3>PERGUNTAS GERADAS PELO RADAR</h3>
     <p class="ax-radar-v3-note">Classifique cada sugestão conforme a pertinência para este atendimento e acrescente perguntas que deveriam ter sido feitas. A captura representa sugestões geradas; nem todas apareceram nas três primeiras posições.</p>
     <p class="ax-radar-v3-note">O áudio e a transcrição bruta não são retidos no dataset de auditoria. O contexto acessível aqui é a documentação clínica desidentificada.</p>
     ${window.NexaCoreRadarReviewV3?.panelHtml(current,current._radarReview)||'<p>Editor do Radar indisponível.</p>'}</div>`;
 }else if(tab==='conduta'){
   const keys=['conduta','orientacoes_alta','exames_sugeridos','prescricao'];
   left=`<div class="ax-pane"><h3>NEXA ORIGINAL</h3>${keys.map(k=>detailSection(LABEL[k]||k,original?.[k])).join('')}${detailSection('Plano clínico estruturado',plan)}</div>`;
   right=`<div class="ax-pane review-right"><h3>VERSÃO FINAL DO MÉDICO · REVISÃO DO AUDITOR</h3>${keys.map(k=>`<div class="ax-section"><strong>${esc(LABEL[k]||k)}</strong><div class="ax-original" style="margin-bottom:7px">${esc(pretty(physician[k]))}</div><textarea class="ax-edit" data-ax-field="${k}">${esc(edit[k]??'')}</textarea></div>`).join('')}${detailSection('Destino / desfecho',dest)}${detailSection('Protocolos/versionamento usados',protocols)}<div class="ax-section"><strong>Comentário / motivo de descarte</strong><textarea id="axNote" class="ax-edit" placeholder="Obrigatório ao descartar">${esc(current._note||'')}</textarea></div></div>`;
 }else{
   let keys=DOC;
   if(tab==='hipotese')keys=['hipotese_diagnostica','cid_medico_final'];
   left=`<div class="ax-pane"><h3>NEXA ORIGINAL</h3>${keys.map(k=>`<div class="ax-section"><strong>${esc(LABEL[k]||k)}</strong><div class="ax-original">${original?esc(pretty(original[k])):'Não disponível no snapshot legado.'}</div></div>`).join('')}</div>`;
   right=`<div class="ax-pane review-right"><h3>VERSÃO FINAL DO MÉDICO · REVISÃO DO AUDITOR</h3>${keys.map(k=>`<div class="ax-section"><strong>${esc(LABEL[k]||k)}</strong><div class="ax-original" style="margin-bottom:7px">${esc(pretty(physician[k]))}</div><div class="ax-actions"><button class="ax-correctok">○ Correto</button><button class="ax-correct">◉ Corrigir</button><button class="ax-problem">● Problema relevante</button></div><textarea class="ax-edit" data-ax-field="${k}">${esc(edit[k]??'')}</textarea><div class="ax-diff"><del>− ${esc(String(physician[k]??'').slice(0,90))}</del><br><ins>+ ${esc(String(edit[k]??'').slice(0,90))}</ins></div></div>`).join('')}<div class="ax-section"><strong>Comentário / motivo de descarte</strong><textarea id="axNote" class="ax-edit" placeholder="Obrigatório ao descartar">${esc(current._note||'')}</textarea></div></div>`;
 }
 $('axRBody').innerHTML=left+right
}

function radarMessage(msg){const el=$('axRadarStatusV3');if(el)el.textContent=msg}
function radarAdd(){
 const h=window.NexaCoreRadarReviewV3;if(!h||!current)return;
 if(current._radarReview?.review_state!=='reviewed'){radarMessage('Conclua a avaliação de todas as perguntas antes de classificar falhas adicionais.');return;}
 try{
  const labels=[...(current._radarReview.labels||[]),{concept:$('axRadarConceptV3').value,issue:$('axRadarIssueV3').value,outcome:$('axRadarOutcomeV3').value}];
  current._radarReview.labels=h.sanitizeLabels(labels,h.conceptOptions(current));
  renderReview('radar');
 }catch(e){radarMessage(String(e.message))}
}
async function radarSave(){
 const h=window.NexaCoreRadarReviewV3;if(!h||!current||!['approved','corrected'].includes(current.status))return;
 const btn=$('axRadarSaveV3');if(btn)btn.disabled=true;
 try{
  const d=current._radarReview,p=h.buildPayload(current,d.review_state,d.labels,d.revision,d.question_reviews,d.missing_questions);
  const version=await rpc('save_nexa_radar_review_v4',{p_case_id:current.id,p_review_state:p.review_state,p_labels:p.labels,p_capture_meta:p.capture_meta,p_expected_revision:p.expected_revision,p_question_reviews:p.question_reviews,p_missing_questions:p.missing_questions});
  current._radarReview.revision=Number(version);radarReviews.set(current.id,{...p,revision:Number(version)});
  radarMessage('Revisão do Radar salva e versionada no servidor.');
 }catch(e){radarMessage('Revisão não salva: '+String(e?.message||e)+'; em conflito, recarregue o caso.')}
 finally{if(btn)btn.disabled=false}
}
function radarQuestionUpdate(target){
 if(!current||!window.NexaCoreRadarReviewV3)return;
 const qid=target.dataset.radarQuestionVerdict||target.dataset.radarQuestionReason;
 if(!qid)return;
 const row=target.closest('[data-question-id]');if(!row)return;
 const verdict=row.querySelector('[data-radar-question-verdict]')?.value||'';
 const reason_code=row.querySelector('[data-radar-question-reason]')?.value||'appropriate';
 let set=(current._radarReview.question_reviews||[]).filter(x=>x.question_id!==qid);
 if(verdict)set.push({question_id:qid,verdict,reason_code});
 current._radarReview.question_reviews=window.NexaCoreRadarReviewV3.sanitizeQuestionReviews(set,window.NexaCoreRadarReviewV3.questionCatalogue(current));
 const badge=$('axRadarReviewCountV4');if(badge)badge.textContent=current._radarReview.question_reviews.length;
}
function radarAddMissing(){
 if(!current||!window.NexaCoreRadarReviewV3)return;
 const helper=window.NexaCoreRadarReviewV3;
 try{
  const missing=[...(current._radarReview.missing_questions||[]),{
   question:$('axRadarMissingTextV4')?.value||'',
   concept:($('axRadarMissingCustomConceptV4')?.value||'').trim()||$('axRadarMissingConceptV4')?.value||'',
   priority:$('axRadarMissingPriorityV4')?.value||'high',
   rationale:$('axRadarMissingReasonV4')?.value||''
  }];
  current._radarReview.missing_questions=helper.sanitizeMissingQuestions(missing);
  renderReview('radar');
 }catch(e){radarMessage('Pergunta não incluída: '+String(e.message))}
}
function reviewClick(e){if(e.target.closest('#axRadarMissingAddV4')){radarAddMissing();return}const remMissing=e.target.closest('[data-ax-radar-missing-remove]');if(remMissing&&current){current._radarReview.missing_questions.splice(Number(remMissing.dataset.axRadarMissingRemove),1);renderReview('radar');return}if(e.target.closest('#axRadarAddV3')){radarAdd();return}const remove=e.target.closest('[data-ax-radar-remove]');if(remove&&current){current._radarReview.labels.splice(Number(remove.dataset.axRadarRemove),1);renderReview('radar');return}if(e.target.closest('#axRadarSaveV3')){radarSave();return}if(e.target.closest('[data-ax-back]')){$('axReview').classList.remove('open');return}const t=e.target.closest('[data-ax-tab]');if(t){if(t.dataset.axTab==='decisao'){document.querySelector('.ax-decision')?.scrollIntoView({behavior:'smooth'});return}renderReview(t.dataset.axTab);return}const d=e.target.closest('[data-ax-decision]');if(d)decide(d.dataset.axDecision)}
async function decide(decision){if(!current||current.status!=='pending'){alert('Este caso já foi auditado.');return}let note=String(current._note||'').trim();if(decision==='discarded'&&!note){note=prompt('Informe o motivo do descarte:','')?.trim()||'';if(!note){alert('O motivo do descarte é obrigatório.');return}current._note=note}const btns=qa('[data-ax-decision]');btns.forEach(b=>b.disabled=true);try{const h=window.NexaCoreRadarReviewV3;if(!h)throw Error('Módulo do Radar não carregado; caso continua pendente.');
 const draft=current._radarReview||{review_state:'not_reviewed',labels:[],revision:0};
 const p=h.buildPayload(current,decision==='discarded'?'not_reviewed':draft.review_state,decision==='discarded'?[]:draft.labels,0,decision==='discarded'?[]:draft.question_reviews,decision==='discarded'?[]:draft.missing_questions);
 const version=await rpc('submit_nexa_audit_review_v4',{p_case_id:current.id,p_decision:decision,p_corrected_fields:decision==='corrected'?(current._edited||physicianFields(current)):null,p_note:note||null,p_radar_review_state:p.review_state,p_radar_labels:p.labels,p_capture_meta:p.capture_meta,p_question_reviews:p.question_reviews,p_missing_questions:p.missing_questions});
 current.status=decision;if(decision!=='discarded')radarReviews.set(current.id,{...p,revision:Number(version)});showSuccess(decision)}catch(e){alert(e.message)}finally{btns.forEach(b=>b.disabled=false)}}
function showSuccess(decision){
 const msg=decision==='discarded'?'Caso descartado, sem incluir suas informações no conjunto de aprendizado.':
  decision==='corrected'?'Correções salvas; dados originais e revisados preservados separadamente.':
  'Caso aprovado; auditoria clínica registrada com o estado da avaliação Radar.';
 // Preserve #axReview and its native event handlers. A previous success screen replaced
 // the entire audit drawer DOM, which broke opening the next case or post-audit revision.
 let panel=$('axReviewSuccessV4');
 if(!panel){panel=document.createElement('div');panel.id='axReviewSuccessV4';panel.className='ax-success';
  panel.style.cssText='position:fixed;inset:0;z-index:68500;display:grid;place-items:center;background:var(--ax-bg);padding:18px;';
  $('axReview').append(panel)}
 panel.innerHTML='<div><div class="circle">✓</div><h2>Auditoria registrada</h2><p>'+esc(msg)+
  '</p><button type="button" id="axAuditNextV4" class="ax-greenbtn" style="min-height:44px;padding:0 24px">Próximo caso</button></div>';
 panel.querySelector('#axAuditNextV4').addEventListener('click',()=>{
  panel.remove();$('axReview').classList.remove('open');current=null;void load(activeView);
 },{once:true});
}

function closeDrawer(){q('#nexaMobileDrawer')?.classList.remove('open');q('#nexaMobileDrawerOverlay')?.classList.remove('open');document.documentElement.classList.remove('nm-drawer-lock')}
function hideLegacy(){['nexaAuditWorkspace','coreAuditModal','auditModal'].forEach(id=>{const el=$(id);if(el){el.classList.remove('open','show');el.hidden=true;el.style.display='none'}})}
function open(){if(!privileged()){alert('Auditoria disponível para administrador/revisor.');return}installStyle();ensure();hideLegacy();closeDrawer();$('nexaAuditExact').classList.add('open');document.documentElement.style.overflow='hidden';syncFinanceAccess();load()}
function close(){resetFinance();if(activeView==='efficiency')activeView='panel';$('nexaAuditExact')?.classList.remove('open');$('axReview')?.classList.remove('open');document.documentElement.style.overflow=''}
function auditTrigger(el){if(!el)return false;if(el.dataset?.mobileOpen==='audit'||el.dataset?.quick==='auditor'||el.dataset?.go==='audit')return true;const id=el.id||'';if(['navAuditBtn','coreAdminBtn','n9AuditorDrawer','n15Auditor','nexaRoleSwitchBtn','nexaDesktopRoleSwitch'].includes(id))return true;return /^auditoria$/i.test((el.textContent||'').trim())}
document.addEventListener('click',e=>{const el=e.target.closest('button,a,[role="button"]');if(!auditTrigger(el))return;e.preventDefault();e.stopImmediatePropagation();open()},true);
installStyle();ensure();syncFinanceAccess();
const financeRoot=$('nexaAuditExact');
new MutationObserver(()=>{
 if(!financeRoot.classList.contains('open')&&financeSessionOwner){
  resetFinance();
  if(activeView==='efficiency')activeView='panel';
 }
}).observe(financeRoot,{attributes:true,attributeFilter:['class']});
let roleBootChecks=0;const roleBoot=setInterval(()=>{roleBootChecks++;if(document.body.classList.contains('nexa-auditor-view')&&privileged()){clearInterval(roleBoot);open()}else if(roleBootChecks>=24)clearInterval(roleBoot)},250);
window.nexaOpenProfessionalAudit=open;window.nexaOpenProfessionalAuditExact=open;window.nexaRefreshAuditExact=()=>load(activeView);window.nexaAuditNavigate18101=view=>{filter='all';return load(view)};window.nexaCloseProfessionalAudit=close;
})();
