/* NEXA v18.11 — Continuous + SOAP shared clinical flow */
(()=>{
'use strict';
if(window.__NEXA_CONTINUOUS_SOAP_V18_11__)return;
window.__NEXA_CONTINUOUS_SOAP_V18_11__=true;

const $=id=>document.getElementById(id);
const q=(sel,root=document)=>root.querySelector(sel);
const qa=(sel,root=document)=>[...root.querySelectorAll(sel)];
const text=v=>String(v??'').trim();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MODE_KEY='nexa_flow_mode_v18_11';
let mounted=false,mode='continuous',assessmentTimer=null,previewTimer=null,assessmentSyncing=false;

function field(key){return key==='conduta'?$('conductRecordText'):q(`.field[data-key="${key}"] textarea`)}
function emit(el){if(!el)return;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
function clinical(){try{return window.nexaClinicalBridge18101?.collect?.()||{}}catch{return{}}}
function assessment(){try{return window.nexaClinicalBridge18101?.assessment?.()||{text:text(field('hipotese_diagnostica')?.value)}}catch{return{text:text(field('hipotese_diagnostica')?.value)}}}
function setAssessment(){
  if(assessmentSyncing)return;
  const value=text(field('hipotese_diagnostica')?.value),cid=text($('physicianCid')?.value).toUpperCase();
  assessmentSyncing=true;try{window.nexaClinicalBridge18101?.setAssessment?.(value,cid)}catch{}finally{assessmentSyncing=false}
  updatePreview();
}
function persistSoon(){try{window.nexaEncounterAutosave18101?.preserve?.('continuous_soap_edit')}catch{}}

function style(){
 if($('nexaContinuousSoapStyle1811'))return;
 const s=document.createElement('style');s.id='nexaContinuousSoapStyle1811';s.textContent=`
 .nexa-v1811-hidden{display:none!important}
 #nexaFlowModeBar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0;padding:8px 10px;border:1px solid var(--nexa-line);border-radius:14px;background:color-mix(in srgb,var(--nexa-surface) 96%,transparent);backdrop-filter:blur(14px);position:fixed;top:calc(var(--nexa-topbar-h,64px) + 8px);left:calc(var(--nexa-sidebar-w,206px) + max(18px,((100vw - var(--nexa-sidebar-w,206px) - 1160px)/2)));width:min(1160px,calc(100vw - var(--nexa-sidebar-w,206px) - 36px));box-sizing:border-box;z-index:1240;box-shadow:0 8px 22px rgba(12,35,48,.06)}
 .nexa-flow-mode-group{display:flex;gap:6px;min-width:0}.nexa-flow-mode{border:1px solid var(--nexa-line);background:var(--nexa-surface-2);color:var(--nexa-muted);border-radius:10px;padding:9px 13px;font-weight:850;cursor:pointer}.nexa-flow-mode.active{background:color-mix(in srgb,var(--nexa-brand) 12%,var(--nexa-surface));border-color:color-mix(in srgb,var(--nexa-brand) 38%,var(--nexa-line));color:var(--nexa-brand)}
 .nexa-flow-mode-hint{font-size:11px;color:var(--nexa-muted);text-align:right}
 #nexaUnifiedFlow{display:grid;gap:14px;padding-top:62px}
 .nexa-flow-section{border:1px solid var(--nexa-line);background:var(--nexa-surface);border-radius:18px;padding:16px;scroll-margin-top:145px}
 .nexa-flow-section-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px}
 .nexa-flow-kicker{font-size:10px;font-weight:900;letter-spacing:.12em;color:var(--nexa-brand);text-transform:uppercase}
 .nexa-flow-section h2{font-size:21px;margin:3px 0;color:var(--nexa-text)}.nexa-flow-section-head p{margin:0;color:var(--nexa-muted);font-size:12px;line-height:1.4}
 .nexa-flow-copy{display:none;border:1px solid var(--nexa-line);background:var(--nexa-surface-2);color:var(--nexa-brand);border-radius:10px;padding:8px 11px;font-weight:850;cursor:pointer;white-space:nowrap}
 body[data-nexa-flow="soap"] .nexa-flow-copy,#nexaFlowExam .nexa-flow-copy{display:inline-flex}
 .nexa-flow-body{display:grid;gap:10px}.nexa-flow-body>.field,.nexa-flow-body>.card,.nexa-flow-body>.radar-card,.nexa-flow-body>.hyp-review,.nexa-flow-body>.clinical-plan,.nexa-flow-body>.final-record-actions{margin:0!important}
 #nexaFlowLive .nexa-live-summary{display:none!important}
 #nexaFlowLive>.nexa-flow-body{display:flex!important;flex-direction:column!important;align-items:stretch!important;grid-template-columns:none!important}
 #nexaFlowLive>.nexa-flow-body>.card,#nexaFlowLive>.nexa-flow-body>.radar-card{width:100%!important;max-width:none!important;min-width:0!important;justify-self:stretch!important;align-self:stretch!important;flex:0 0 auto!important}
 #nexaFlowLive #realtimeRadarCard,#nexaFlowLive .card.rec-zone{width:100%!important;max-width:none!important;margin-left:0!important;margin-right:0!important}
 #nexaFlowLive #processBtn,#nexaFlowLive #resetBtn{width:auto!important;margin:0!important}
 #nexaUnifiedConsent{display:flex;align-items:flex-start;gap:10px;width:min(760px,100%);margin:0 0 12px;padding:11px 12px;border:1px solid var(--nexa-line);border-radius:12px;background:var(--nexa-surface-2);color:var(--nexa-text);cursor:pointer}
 #nexaUnifiedConsent input{width:22px!important;height:22px!important;min-width:22px!important;margin:1px 0 0!important;padding:0!important;accent-color:var(--nexa-brand);cursor:pointer}
 #nexaUnifiedConsent span{display:flex;flex-direction:column;gap:2px;min-width:0}#nexaUnifiedConsent strong{font-size:11px}#nexaUnifiedConsent small{font-size:10px;line-height:1.35;color:var(--nexa-muted)}
 #nexaUnifiedConsent:focus-within{border-color:var(--nexa-brand);box-shadow:0 0 0 3px color-mix(in srgb,var(--nexa-brand) 12%,transparent)}
 .nexa-flow-process-row{display:flex;gap:8px;flex-wrap:wrap}
 .nexa-flow-process-row>button{flex:1 1 180px;min-height:42px}
 .nexa-quick-composer{border:1px solid var(--nexa-line);background:var(--nexa-bg);border-radius:14px;padding:12px;margin:9px 0}
 .nexa-quick-composer h4{margin:0 0 9px;font-size:13px;color:var(--nexa-text)}.nexa-quick-group{margin-top:10px}.nexa-quick-group:first-of-type{margin-top:0}.nexa-quick-group-label{font-size:10px;font-weight:900;letter-spacing:.06em;color:var(--nexa-muted);text-transform:uppercase;margin-bottom:6px}
 .nexa-chip-row{display:flex;gap:6px;flex-wrap:wrap}.nexa-chip{border:1px solid var(--nexa-line);background:var(--nexa-surface);color:var(--nexa-text);border-radius:999px;padding:7px 10px;font-size:11px;font-weight:750;cursor:pointer}.nexa-chip.active{background:#e7f8f4;border-color:#74cdbd;color:#087a68}.nexa-chip:focus-visible,.nexa-flow-mode:focus-visible,.nexa-flow-copy:focus-visible{outline:3px solid color-mix(in srgb,var(--nexa-brand) 28%,transparent);outline-offset:2px}
 .nexa-legacy-exam{margin:10px 0;border:1px dashed var(--nexa-line);border-radius:12px;background:var(--nexa-surface-2)}.nexa-legacy-exam summary{cursor:pointer;padding:10px 12px;font-size:11px;font-weight:800;color:var(--nexa-muted)}.nexa-legacy-exam-body{padding:0 10px 10px}
 .nexa-assessment-assist{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end;border-top:1px solid var(--nexa-line);margin-top:10px;padding-top:10px}.nexa-assessment-assist label{display:block;font-size:10px;font-weight:850;color:var(--nexa-muted);margin-bottom:4px}.nexa-assessment-assist input{width:100%;min-height:40px}.nexa-assessment-assist button{min-height:40px;border:1px solid var(--nexa-line);border-radius:10px;background:var(--nexa-surface);color:var(--nexa-brand);font-weight:850;padding:0 12px}
 .nexa-cid-state{font-size:10px;color:var(--nexa-muted);margin-top:6px}.nexa-cid-state strong{color:var(--nexa-text)}
 .nexa-plan-quick{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.nexa-plan-quick .nexa-chip{border-radius:11px;text-align:left;min-height:52px;white-space:normal}
 .nexa-plan-live-list{display:grid;gap:5px;margin-top:10px}.nexa-plan-line{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;border:1px solid var(--nexa-line);border-radius:10px;padding:8px 9px;background:var(--nexa-surface)}.nexa-plan-line span{font-size:11px;line-height:1.35}.nexa-plan-line-actions{display:flex;gap:3px}.nexa-plan-line button{border:0;background:transparent;color:var(--nexa-muted);cursor:pointer;padding:3px 5px}

 #nexaUnifiedFlow .nexa-radar-actions>.nexa-speaker-optin,#nexaUnifiedFlow #nfRecActions>.nf-speaker-optin{display:none!important}
 #nexaFlowLive .nexa-flow-speaker-option{display:flex!important;order:0;flex:1 0 100%;margin:0!important}
 #nexaFlowLive .nexa-flow-speaker-option input{min-width:20px;width:20px}
 #nexaFlowExam #examSystems{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;max-height:none;overflow:visible}
 #nexaFlowExam #examSystems .exam-check{display:flex;align-items:center;margin:0;min-height:44px;padding:9px;border:1px solid var(--nexa-line);border-radius:10px;background:var(--nexa-surface-2);color:var(--nexa-text)}
 #nexaFlowExam #examSystems .exam-check span{font-size:11px;white-space:normal}
 #nexaFlowExam #examPhysicalBlock textarea{min-height:145px}
 #nexaFlowExam #copyExamBtn{display:none!important}
 
 /* The conduct library is the sole entry point for reusable clinical actions. */
 #nexaFlowPlan #conductBlock{display:block!important}
 #nexaFlowPlan #conductPickerBody{display:block!important}
 #nexaFlowPlan #toggleConductPickerBtn{display:none!important}
 #nexaFlowPlan #conductList{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:8px;max-height:none!important;overflow:visible!important}
 #nexaFlowPlan #conductList .conduct-item{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border-radius:11px}
 #nexaFlowPlan #conductList .conduct-item-main{flex:1;min-width:0;padding:3px 0;cursor:pointer}
 #nexaFlowPlan #conductList .conduct-item-main:focus-visible{outline:2px solid var(--nexa-brand);outline-offset:3px;border-radius:4px}
 #nexaFlowPlan #conductList .conduct-item-preview{font-size:12px!important;line-height:1.45!important;color:var(--nexa-text)!important;white-space:pre-wrap!important;overflow:visible!important;overflow-wrap:anywhere!important;display:block!important;-webkit-line-clamp:unset!important;line-clamp:unset!important}
 #nexaFlowPlan .conduct-picker:not(.nexa-library-order-mode) .conduct-item-actions{display:none!important}
 #nexaFlowPlan .conduct-picker:not(.nexa-library-order-mode) .conduct-drag-handle{display:none!important}
 #nexaFlowPlan .conduct-picker.nexa-library-order-mode .conduct-item-actions{display:flex!important;gap:6px;flex-wrap:wrap}
 #nexaFlowPlan .conduct-picker.nexa-library-order-mode .conduct-item-actions button{border:1px solid var(--nexa-line);border-radius:7px;background:var(--nexa-surface-2);padding:6px 8px;font-size:11px;color:var(--nexa-text)}
 #nexaFlowPlan .conduct-picker.nexa-library-order-mode .conduct-drag-handle{display:grid!important}
 #nexaFlowPlan #nexaOrderLibraryBtn{min-width:150px}
 #nexaFlowPlan #conductRecordText{display:block!important;width:100%;min-height:130px;font-size:13px;line-height:1.5;margin-top:12px}
 #nexaFlowPlan .conduct-actions{margin-top:10px}
 #nexaFlowPlan .conduct-actions #addConductTemplateBtn{font-size:12px;padding:10px 13px!important}
 #nexaFlowPlan .conduct-picker .learning{font-size:11px;line-height:1.5}
 @media(max-width:820px){
   #nexaFlowPlan .conduct-picker-head{align-items:flex-start}
   #nexaFlowPlan #nexaOrderLibraryBtn{flex:0 0 auto;min-width:0}
   #nexaFlowPlan .conduct-picker.nexa-library-order-mode .conduct-item-actions{flex-direction:column}
   #nexaFlowPlan #conductList .conduct-item-preview{font-size:12px!important}
 }
 #nexaFlowPlan #nexaTimestampConductBtn{display:none!important}
 #nexaFlowPlan #conductList{display:grid!important;grid-template-columns:1fr!important;gap:6px;max-height:none!important}
 #nexaFlowPlan .conduct-item-preview{display:block!important;-webkit-line-clamp:unset!important;line-clamp:unset!important;white-space:pre-wrap!important;overflow:visible!important;overflow-wrap:anywhere}
 #nexaFlowPlan .nexa-preset-row{display:grid!important;grid-template-columns:1fr!important;overflow:visible;max-height:330px;overflow-y:auto}
 #nexaFlowPlan .nexa-quick-group:has(#nexaPlanPresets){display:none!important}
 #nexaFlowPlan .nexa-plan-action-card[data-plan-jump="rxGuidancePreview"],
 #nexaFlowPlan .nexa-plan-action-card[data-plan-jump="conductBlock"]{display:none!important}
 #nexaFlowPlan .conduct-picker:not(.nexa-library-order-mode) .conduct-drag-handle,
 #nexaFlowPlan .conduct-picker:not(.nexa-library-order-mode) .conduct-item-actions button:nth-child(-n+2){display:none!important}
 #nexaFlowPlan .conduct-picker.nexa-library-order-mode .conduct-drag-handle{display:flex!important}
 #nexaFlowPlan #nexaOrderLibraryBtn{min-width:148px}
 #nexaFlowPlan .nexa-preset{max-width:none!important;width:100%;white-space:normal}
 #nexaFlowPlan .nexa-preset small{display:block;white-space:pre-wrap!important;overflow:visible!important;text-overflow:clip!important;font-size:11px}
 #nexaFlowPlan .nexa-plan-line{grid-template-columns:1fr}
 #nexaFlowPlan .nexa-plan-quick{grid-template-columns:repeat(2,minmax(0,1fr))}
 #nexaFlowAssessment .nexa-assessment-assist{grid-template-columns:minmax(0,1fr) auto;align-items:end}
 #nexaFlowAssessment .nexa-assessment-actions{display:flex;flex-wrap:wrap;gap:6px}
 #nexaFlowAssessment .nexa-assessment-actions button{padding:9px 12px}
 @media(max-width:820px){
  #nexaFlowExam #examSystems{grid-template-columns:repeat(2,minmax(0,1fr))}
  #nexaFlowAssessment .nexa-assessment-assist{grid-template-columns:1fr}
  #nexaFlowAssessment .nexa-assessment-actions button{flex:1 1 130px}
 }
 .nexa-preset-row{display:flex;gap:7px;overflow-x:auto;padding:2px 0 4px}.nexa-preset{flex:0 0 auto;border:1px solid var(--nexa-line);background:var(--nexa-surface);border-radius:11px;padding:9px 11px;max-width:240px;text-align:left;cursor:pointer}.nexa-preset b{display:block;font-size:11px}.nexa-preset small{display:block;color:var(--nexa-muted);font-size:9px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nexa-preset-empty{font-size:11px;color:var(--nexa-muted)}
 #nexaFlowPreview{white-space:pre-wrap;margin:0;max-height:420px;overflow:auto;border:1px solid var(--nexa-line);background:var(--nexa-bg);border-radius:13px;padding:13px;font:500 12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--nexa-text)}
 .nexa-flow-final-actions{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}.nexa-flow-final-actions button{border:0;border-radius:11px;padding:11px 15px;background:#0b4965;color:#fff;font-weight:900;cursor:pointer}
 body[data-nexa-flow="soap"] #finalRecordActions{display:none!important}
 body[data-nexa-flow="continuous"] .nexa-soap-only{display:none!important}
 #nexaUnifiedFlow .nexa-stage-head{display:none!important}
 #nexaUnifiedFlow #structuredRecordTitle{display:none!important}
 #nexaUnifiedFlow .nexa-summary-copybar{display:none!important}
 #nexaUnifiedFlow #hypothesisReviewBlock{border-style:dashed!important}
 #nexaUnifiedFlow .toggle-row{display:none!important}
 @media(max-width:820px){
  #nexaFlowModeBar{position:fixed;top:calc(58px + max(8px,env(safe-area-inset-top)));left:10px;right:10px;width:auto;border-radius:13px;padding:6px;z-index:1440}.nexa-flow-mode-group{width:100%}.nexa-flow-mode{flex:1;padding:9px 8px;font-size:11px}.nexa-flow-mode-hint{display:none}
  #nexaUnifiedFlow{padding-top:58px}
  .nexa-flow-section{padding:12px;border-radius:15px;scroll-margin-top:136px}.nexa-flow-section h2{font-size:18px}.nexa-flow-section-head{margin-bottom:9px}.nexa-flow-section-head p{font-size:11px}
  .nexa-plan-quick{grid-template-columns:1fr 1fr}.nexa-assessment-assist{grid-template-columns:1fr}.nexa-assessment-assist button{width:100%}
  .nexa-flow-final-actions{display:grid}.nexa-flow-final-actions button{width:100%;min-height:46px}
 }
 @media(max-width:900px){
  html.nexa-mobile-v1867 #nexaFlowModeBar{top:calc(var(--nm-header,116px) + env(safe-area-inset-top,0px) + 8px);left:10px;right:10px;width:auto;z-index:17900}
  html.nexa-mobile-v1867 #nexaUnifiedFlow{padding-top:58px}
 }
 `;document.head.appendChild(s)
}

// The canonical conduct_templates library, rendered by index.html, is the
// only source of reusable actions. A click writes directly to conductRecordText.
// Template sort_order (saved per physician) never sorts the patient's plan.
function ensureConductLibraryOpen(){
  const body=$('conductPickerBody');
  if(body)body.classList.add('open');
  const trigger=$('toggleConductPickerBtn');
  if(trigger)trigger.textContent='Recolher biblioteca';
}


function composeS(c=clinical()){
 return [
  ['QP',c.queixa_principal],
  ['HDA',c.hda],
  ['HMP — HISTÓRIA MÓRBIDA PREGRESSA',c.antecedentes],
  ['COMORBIDADES',c.comorbidades],
  ['MEDICAÇÕES EM USO',c.medicacoes],
  ['ALERGIAS',c.alergias]
 ].filter(([,v])=>text(v)).map(([k,v])=>`${k}:\n${text(v)}`).join('\n\n');
}
function composeO(c=clinical()){return [['SINAIS VITAIS',c.sinais_vitais],['EXAME FÍSICO',c.exame_fisico]].filter(([,v])=>text(v)).map(([k,v])=>`${k}:\n${text(v)}`).join('\n\n')}
// CID de sintoma posto pelo NEXA não entra na cópia; o de hipótese só ouvida entra sem a palavra "confirmado".
function cids(){const l=(assessment().cid_automatico==='sintoma'?[]:window.nexaClinicalBridge18101?.diagnosticos?.()||[]).map(x=>text(x.cid)).filter(Boolean),p=text(assessment().confirmed_cid);return [...new Set([p,...l].filter(Boolean))].join(', ')}
function composeA(c=clinical()){
 const a=assessment(),parts=[text(c.hipotese_diagnostica||a.text)];if(cids())parts.push(`CID: ${cids()}`);return parts.filter(Boolean).join('\n');
}
function valueOf(id){const el=$(id);return text(el?.value||el?.textContent)}
const fraseIA=()=>{try{return window.nexaClinicalBridge18101?.fraseIA?.()||''}catch{return''}};
function composeP(c=clinical()){
 return [['CONDUTAS',c.conduta],['EXAMES',valueOf('suggestedExams')],['PRESCRIÇÃO',valueOf('suggestedPrescription')],['USO DE IA',fraseIA()]].filter(([,v])=>text(v)).map(([k,v])=>`${k}:\n${text(v)}`).join('\n\n');
}
function composeContinuous(c=clinical()){
 return [['QUEIXA PRINCIPAL',c.queixa_principal],['HISTÓRIA DA DOENÇA ATUAL',c.hda],['HMP — HISTÓRIA MÓRBIDA PREGRESSA',c.antecedentes],['COMORBIDADES',c.comorbidades],['MEDICAÇÕES EM USO',c.medicacoes],['ALERGIAS',c.alergias],['SINAIS VITAIS',c.sinais_vitais],['EXAME FÍSICO',c.exame_fisico],['AVALIAÇÃO / HIPÓTESE',c.hipotese_diagnostica],[assessment().cid_automatico==='fala'&&!text(assessment().confirmed_cid)?'CID':'CID CONFIRMADO',cids()],['CONDUTAS',c.conduta],['USO DE IA',fraseIA()]].filter(([,v])=>text(v)).map(([k,v])=>`${k}:\n${text(v)}`).join('\n\n');
}
function composeSoap(){return [['S',composeS()],['O',composeO()],['A',composeA()],['P',composeP()]].filter(([,v])=>text(v)).map(([k,v])=>`${k} — ${k==='S'?'SUBJETIVO':k==='O'?'OBJETIVO':k==='A'?'AVALIAÇÃO':'PLANO'}\n${v}`).join('\n\n')}
async function copyText(value,label){
 const v=text(value);if(!v)return;
 try{await navigator.clipboard.writeText(v)}catch{const ta=document.createElement('textarea');ta.value=v;document.body.appendChild(ta);ta.select();document.execCommand?.('copy');ta.remove()}
 const el=$('nexaFlowCopyFeedback');if(el){el.textContent='✓ '+label+' copiado';clearTimeout(el.__t);el.__t=setTimeout(()=>el.textContent='',1600)}
}
function updatePreview(){clearTimeout(previewTimer);previewTimer=setTimeout(()=>{const p=$('nexaFlowPreview');if(p)p.textContent=mode==='soap'?composeSoap():composeContinuous();const state=$('nexaCidState'),a=assessment();if(state)state.innerHTML=a.confirmed_cid?`CID confirmado: <strong>${esc(a.confirmed_cid)}</strong>`:(a.suggested_cid?`Sugestão disponível: <strong>${esc(a.suggested_cid)}</strong> · opcional`:'CID opcional · nenhum CID confirmado')},50)}

function section(id,kicker,title,desc,copyLabel){
 const s=document.createElement('section');s.className='nexa-flow-section';s.id=id;s.innerHTML=`<div class="nexa-flow-section-head"><div><div class="nexa-flow-kicker">${kicker}</div><h2>${title}</h2><p>${desc}</p></div>${copyLabel?`<button type="button" class="nexa-flow-copy" data-copy="${copyLabel}">Copiar ${copyLabel}</button>`:''}</div><div class="nexa-flow-body"></div>`;return s
}
function titles(){
 const soap=mode==='soap',map=soap?{
  history:['S — SUBJETIVO','Subjetivo','História, antecedentes, medicações e alergias.'],
  exam:['O — OBJETIVO','Objetivo','Exame físico editável e resultados complementares.'],
  assessment:['A — AVALIAÇÃO','Avaliação','Texto livre primeiro. CID é assistência opcional.'],
  plan:['P — PLANO','Plano','Condutas, exames e prescrição.']
 }:{
  history:['HISTÓRIA','História / HDA','Revise a história clínica sem sair do atendimento.'],
  exam:['EXAME FÍSICO','Exame físico','Clique para compor e complemente livremente.'],
  assessment:['AVALIAÇÃO','Avaliação / hipótese','Escreva livremente; associe CID somente se desejar.'],
  plan:['PLANO','Plano / condutas','Componha por clique, modelos salvos ou texto livre.']
 };
 for(const [key,[kick,title,desc]] of Object.entries(map)){
  const sec=$('nexaFlow'+key[0].toUpperCase()+key.slice(1));if(!sec)continue;q('.nexa-flow-kicker',sec).textContent=kick;q('h2',sec).textContent=title;q('.nexa-flow-section-head p',sec).textContent=desc;
 }
 const finalTitle=q('#nexaFlowFinal h2');if(finalTitle)finalTitle.textContent=soap?'Resumo SOAP':'Prontuário final';
 const finalDesc=q('#nexaFlowFinal .nexa-flow-section-head p');if(finalDesc)finalDesc.textContent=soap?'Copie cada bloco ou o SOAP completo.':'Revise e copie o prontuário completo.';
 const finalBtn=$('nexaFlowCopyAll');if(finalBtn)finalBtn.textContent=soap?'Copiar SOAP completo':'Copiar prontuário completo';
}
function setMode(next){
 mode=next==='soap'?'soap':'continuous';document.body.dataset.nexaFlow=mode;try{sessionStorage.setItem(MODE_KEY,mode)}catch{}
 qa('.nexa-flow-mode').forEach(b=>b.classList.toggle('active',b.dataset.flowMode===mode));titles();syncNavigation();updatePreview();window.dispatchEvent(new CustomEvent('nexa:flow-mode',{detail:{mode}}));
}
function syncNavigation(){
 const soap=mode==='soap';
 const shellContinuous=q('#nfShell [data-go="radar"]'),shellSoap=q('#nfShell [data-go="summary"]');
 if(shellContinuous){shellContinuous.textContent='Contínuo';shellContinuous.classList.toggle('active',!soap)}
 if(shellSoap){shellSoap.textContent='SOAP rápido';shellSoap.classList.toggle('active',soap)}
 const radar=q('.nexa-side-item[data-desk-stage="radar"]');if(radar){radar.innerHTML='↕ <span>Contínuo</span>';radar.classList.toggle('active',!soap)}
 const soapSide=$('nexaSoapSideNav');if(soapSide)soapSide.classList.toggle('active',soap);
 qa('.nexa-desktop-tab[data-desk-stage]').forEach((b,i)=>{if(i===0){b.textContent='Contínuo';b.classList.toggle('active',!soap);b.style.display=''}else if(i===1){b.textContent='SOAP rápido';b.classList.toggle('active',soap);b.style.display=''}else b.style.display='none'});
 const mobile=qa('#nexaDoctorBottom .nexa-docnav[data-stage]');mobile.forEach((b,i)=>{if(i===0){b.innerHTML='<span class="ico">↕</span>Contínuo';b.classList.toggle('active',!soap);b.style.display=''}else if(i===1){b.innerHTML='<span class="ico">S/O</span>SOAP';b.classList.toggle('active',soap);b.style.display=''}else b.style.display='none'});
}

function mount(){
 if(mounted)return true;
 const host=$('nexaStageHost');if(!host)return false;   // a tela ainda não montou: tenta de novo no próximo ciclo
 const radar=q('.nexa-stage-view[data-stage="radar"]',host),summary=q('.nexa-stage-view[data-stage="summary"]',host),hyp=q('.nexa-stage-view[data-stage="hypothesis"]',host),plan=q('.nexa-stage-view[data-stage="plan"]',host);
 if(!host||!radar||!summary||!hyp||!plan||!$('examPhysicalBlock')||!field('hipotese_diagnostica')||!$('conductBlock'))return false;
 style();
 const sideRadar=q('.nexa-side-item[data-desk-stage="radar"]');
 if(sideRadar&&!$('nexaSoapSideNav')){const soapNav=document.createElement('button');soapNav.type='button';soapNav.id='nexaSoapSideNav';soapNav.className='nexa-side-item';soapNav.innerHTML='S/O <span>SOAP rápido</span>';soapNav.onclick=()=>{sideRadar.click();setTimeout(()=>setMode('soap'),0)};sideRadar.after(soapNav)}
 const bar=document.createElement('div');bar.id='nexaFlowModeBar';bar.innerHTML='<div class="nexa-flow-mode-group"><button type="button" class="nexa-flow-mode" data-flow-mode="continuous">Contínuo</button><button type="button" class="nexa-flow-mode" data-flow-mode="soap">SOAP rápido</button></div><div class="nexa-flow-mode-hint">Mesmo atendimento · mesma persistência</div>';
 const root=document.createElement('div');root.id='nexaUnifiedFlow';
 const live=section('nexaFlowLive','ATENDIMENTO','Consulta em andamento','Gravação, transcrição e Radar acompanham o caso em tempo real.','');
 const history=section('nexaFlowHistory','HISTÓRIA','História / HDA','Revise a história clínica sem sair do atendimento.','S');
 const exam=section('nexaFlowExam','EXAME FÍSICO','Exame físico','Clique para compor e complemente livremente.','O');
 const assess=section('nexaFlowAssessment','AVALIAÇÃO','Avaliação / hipótese','Escreva livremente; associe CID somente se desejar.','A');
 const planSec=section('nexaFlowPlan','PLANO','Plano / condutas','Componha por clique, modelos salvos ou texto livre.','P');
 const finalSec=section('nexaFlowFinal','SAÍDA','Prontuário final','Revise e copie o prontuário completo.','');
 root.append(live,history,exam,assess,planSec,finalSec);host.prepend(bar,root);

 const liveBody=q('.nexa-flow-body',live);
 for(const el of [...radar.children])if(!el.classList.contains('nexa-stage-head')&&!el.classList.contains('nexa-live-summary'))liveBody.appendChild(el);

 // One consent source of truth: expose the existing native checkbox inside
 // the recorder that is actually visible in the unified Continuous/SOAP flow.
 const nativeConsent=$('consent'),recZone=q('.card.rec-zone',liveBody)||q('.card.rec-zone');
 if(nativeConsent&&recZone&&!$('nexaUnifiedConsent')){
  const consentHost=document.createElement('label');consentHost.id='nexaUnifiedConsent';
  consentHost.innerHTML='<span><strong>Consentimento para gravação e uso de IA</strong><small>Confirmo que o paciente foi informado da gravação e do uso de inteligência artificial para documentar a consulta, e concordou.</small></span>';
  nativeConsent.style.removeProperty('display');nativeConsent.removeAttribute('hidden');nativeConsent.tabIndex=0;
  consentHost.prepend(nativeConsent);recZone.prepend(consentHost);
 }
 const processRow=document.createElement('div');processRow.className='nexa-flow-process-row';
 const voiceOption=$('identifySpeakersLegacy')?.closest('.nexa-speaker-optin');
 if(voiceOption){
  processRow.appendChild(voiceOption);
  voiceOption.classList.add('nexa-flow-speaker-option');
  voiceOption.querySelector('input').checked=false;
 }
 for(const id of ['processBtn','resetBtn'])if($(id))processRow.appendChild($(id));
 liveBody.appendChild(processRow);
 const speakerCheckbox=$('identifySpeakersLegacy');
 if(speakerCheckbox){
  const ids=['identifySpeakers','identifySpeakersToolbar','identifySpeakersLegacy'];
  ids.forEach(id=>{const checkbox=$(id);if(checkbox){
   checkbox.checked=false;
   checkbox.addEventListener('change',()=>ids.forEach(other=>{if(other!==id&&$(other))$(other).checked=checkbox.checked}));
  }});
 }

 const histBody=q('.nexa-flow-body',history);
 const grid=q('.nexa-stage-summary-fields',summary);
 if(grid){
  for(const el of [...grid.children])if(el.id!=='examPhysicalBlock'&&el.dataset.key!=='sinais_vitais')histBody.appendChild(el);
 }
 const toolbar=q('.toolbar',summary);if(toolbar)histBody.appendChild(toolbar);
 const banner=$('bannerArea');if(banner)histBody.appendChild(banner);

 const examBody=q('.nexa-flow-body',exam);
 const vital=q('.field[data-key="sinais_vitais"]');if(vital){examBody.appendChild(vital);vital.classList.add('nexa-v1811-hidden');}
 const examBlock=$('examPhysicalBlock');
 if(examBlock){
  examBody.appendChild(examBlock);
  const duplicateCopy=$('copyExamBtn');if(duplicateCopy)duplicateCopy.classList.add('nexa-v1811-hidden');
 }

 const assessBody=q('.nexa-flow-body',assess),hypField=q('.field[data-key="hipotese_diagnostica"]');
 assessBody.appendChild(hypField);
 const assist=document.createElement('div');assist.className='nexa-assessment-assist';
 assist.innerHTML='<div id="nexaCidInputSlot"><label>CID-10 opcional · pode ser alterado</label></div><div class="nexa-assessment-actions"><button type="button" id="nexaChangeCid">Alterar CID</button><button type="button" id="nexaAssociateCid">Confirmar avaliação / CID</button></div><div class="nexa-cid-state" id="nexaCidState" role="status" aria-live="polite"></div>';
 const slot=q('#nexaCidInputSlot',assist),cid=$('physicianCid'),hint=$('physicianCidHint');if(cid)slot.appendChild(cid);if(hint)slot.appendChild(hint);assessBody.appendChild(assist);
 const review=$('hypothesisReviewBlock');if(review){const d=document.createElement('details');d.className='nexa-legacy-exam';d.innerHTML=`<summary>${window.NexaModoConsulta?.ativo?.()?'CID e confirmação':'Assistência diagnóstica avançada'}</summary><div class="nexa-legacy-exam-body"></div>`;q('.nexa-legacy-exam-body',d).appendChild(review);assessBody.appendChild(d)}

 const planBody=q('.nexa-flow-body',planSec);
 const conduct=$('conductBlock');
 planBody.appendChild(conduct);
 const nativePicker=q('.conduct-picker',conduct);
 const title=q('.conduct-picker-head strong',conduct);
 if(title)title.textContent='Biblioteca de condutas · toque para adicionar';
 ensureConductLibraryOpen();
 const conductPicker=nativePicker,conductHead=q('.conduct-picker-head',conduct);
 if(conductPicker&&conductHead&&!$('nexaOrderLibraryBtn')){
  const manage=document.createElement('button');manage.id='nexaOrderLibraryBtn';manage.type='button';
  manage.className='btn ghost';manage.textContent='Organizar biblioteca';
  manage.onclick=()=>{
    const active=!conductPicker.classList.contains('nexa-library-order-mode');
    if(active){
      const search=$('conductSearchInput');
      if(search?.value){search.value='';search.dispatchEvent(new Event('input',{bubbles:true}))}
    }
    conductPicker.classList.toggle('nexa-library-order-mode',active);
    manage.textContent=active?'Concluir organização':'Organizar biblioteca';
    manage.setAttribute('aria-pressed',active?'true':'false');
    ensureConductLibraryOpen();
  };
  conductHead.appendChild(manage);
 }
 // The legacy Plan V3 tabs hide external details with .nexa-plan-v3-detail.
 // Once Condutas/Orientações are mounted as first-class sections of the unified
 // Continuous/SOAP plan, they must no longer inherit that legacy visibility gate.
 conduct.classList.remove('nexa-plan-v3-detail','active');
 const clinicalPlan=$('clinicalPlanBlock');if(clinicalPlan){
  planBody.appendChild(clinicalPlan);
  qa('.nexa-plan-action-card',clinicalPlan).filter(b=>/condutas/i.test(b.textContent||'')).forEach(b=>b.classList.add('nexa-v1811-hidden'));
 }
 const guidance=q('.field[data-key="orientacoes_alta"]');if(guidance){planBody.appendChild(guidance);guidance.classList.add('nexa-v1811-hidden')}

 const finalBody=q('.nexa-flow-body',finalSec),preview=document.createElement('pre');preview.id='nexaFlowPreview';finalBody.appendChild(preview);
 const feedback=document.createElement('div');feedback.id='nexaFlowCopyFeedback';feedback.className='nexa-cid-state';finalBody.appendChild(feedback);
 const actions=document.createElement('div');actions.className='nexa-flow-final-actions';actions.innerHTML='<button type="button" id="nexaFlowCopyAll">Copiar prontuário completo</button>';finalBody.appendChild(actions);
 const originalFinal=$('finalRecordActions');if(originalFinal){finalBody.appendChild(originalFinal);originalFinal.classList.add('nexa-v1811-hidden')}

 for(const view of [radar,summary,hyp,plan])view.classList.add('nexa-v1811-hidden');
 qa('.nexa-flow-mode',bar).forEach(b=>b.onclick=()=>setMode(b.dataset.flowMode));
 qa('.nexa-flow-copy',root).forEach(b=>b.onclick=()=>{const key=b.dataset.copy;copyText(key==='S'?composeS():key==='O'?composeO():key==='A'?composeA():composeP(),key)});
 $('nexaFlowCopyAll').onclick=()=>copyText(mode==='soap'?composeSoap():composeContinuous(),mode==='soap'?'SOAP completo':'Prontuário completo');
 $('nexaChangeCid').onclick=()=>{$('physicianCid')?.focus();$('physicianCid')?.select()};
 $('nexaAssociateCid').onclick=async()=>{
   const result=window.nexaHypothesisCidGuard1911?.validate?.()||{valid:true,code:text($('physicianCid')?.value)};
   if(!result.valid){$('physicianCid')?.focus();return}
   const value=text(field('hipotese_diagnostica')?.value);
   if(!value){$('nexaCidState').textContent='Escreva uma hipótese antes de confirmar.';return}
   const review=window.nexaClinicalBridge18101?.reviewAssessment;
   if(typeof review!=='function'){$('nexaCidState').textContent='Validação ainda indisponível. Tente novamente.';return}
   clearTimeout(assessmentTimer);
   try{
     await review(value,result.code||'');
     $('nexaCidState').textContent='✓ Avaliação revisada pelo médico · CID '+(result.code||'não informado');
     updatePreview();
   }catch(error){$('nexaCidState').textContent='Não foi possível salvar a validação. Tente novamente.';console.warn('[NEXA] Revisão médica não persistida',error)}
 };
 field('hipotese_diagnostica')?.addEventListener('input',()=>{if(assessmentSyncing)return;clearTimeout(assessmentTimer);assessmentTimer=setTimeout(setAssessment,260)});
 field('exame_fisico')?.addEventListener('input',()=>updatePreview());
 field('conduta')?.addEventListener('input',updatePreview);
 document.addEventListener('input',e=>{if(e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLInputElement)updatePreview()},true);

 ensureConductLibraryOpen();
 try{mode=sessionStorage.getItem(MODE_KEY)==='soap'?'soap':'continuous'}catch{mode='continuous'}
 setMode(mode);mounted=true;window.dispatchEvent(new CustomEvent('nexa:continuous-soap-mounted'));return true;
}

document.addEventListener('click',e=>{
 const side=e.target.closest?.('.nexa-side-item[data-desk-stage="radar"]');if(side)setTimeout(()=>setMode('continuous'),0);
 const desk=e.target.closest?.('.nexa-desktop-tab[data-desk-stage]');if(desk){
  const tabs=qa('.nexa-desktop-tab[data-desk-stage]'),idx=tabs.indexOf(desk);if(idx===0)setTimeout(()=>setMode('continuous'),0);if(idx===1)setTimeout(()=>setMode('soap'),0);
 }
 const mob=e.target.closest?.('#nexaDoctorBottom .nexa-docnav[data-stage]');if(mob){
  const arr=qa('#nexaDoctorBottom .nexa-docnav[data-stage]'),idx=arr.indexOf(mob);if(idx===0)setTimeout(()=>setMode('continuous'),0);if(idx===1)setTimeout(()=>setMode('soap'),0);
 }
},true);

let tries=0;const timer=setInterval(()=>{if(mount()||$('nexaStageHost')&&++tries>80)clearInterval(timer)},125);
window.addEventListener('nexa:consultation-reset',()=>setTimeout(()=>{
 ['identifySpeakersLegacy','identifySpeakers','identifySpeakersToolbar'].forEach(id=>{if($(id))$(id).checked=false});
 ensureConductLibraryOpen();
 const picker=q('#conductBlock .conduct-picker');
 picker?.classList.remove('nexa-library-order-mode');
 const manage=$('nexaOrderLibraryBtn');
 if(manage){manage.textContent='Organizar biblioteca';manage.setAttribute('aria-pressed','false')}
 updatePreview();
},50));
window.nexaContinuousSoap1811={mount,setMode,get mode(){return mode},composeS,composeO,composeA,composeP,composeSoap,composeContinuous};
})();