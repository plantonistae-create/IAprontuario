/* NEXA Radar 3.0 — Clinical Fast Flow. ONE consolidated presentation layer over the existing clinical contracts (window.nexaRadar: state, respond, undoLast, reviewAlert, setEnabled).
 * It does NOT own clinical state and does NOT interpret transcripts: every channel (live transcript, quick answers, typed fields, corrections) already feeds the single controller state, which this module only renders.
 * Areas: A header (status, coverage, switch) · B alerts · C three essentials · D focused question · E next items + clarified + closing summary.
 * Never changes the focus while the physician is typing; never writes to the clinical note by itself; NSA / Não sabe are never negations. */
(function(root){
 'use strict';
 const doc=root.document,$=id=>doc.getElementById(id);
 const ESS=[['allergies','Alergias'],['comorbidities','Comorbidades'],['medicines','Medicamentos de uso contínuo']];
 const ESS_IDS=new Set(ESS.map(e=>e[0]));
 const PR={critical:0,high:1,moderate:2,low:3};
 const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const api=()=>root.nexaRadar,gate=()=>root.nexaRadarGate;
 let focusId=null,manual=false,seenConf=new Set(),skipped=new Set(),scope='',lastHtml={},tempMode=false,openAlert=null,undoable=false;
 // ---------------------------------------------------------------- style
 const CSS=`
 #nexaR3{--r3-bg:var(--nexa-surface,#fff);--r3-bg2:var(--nexa-surface-2,#f8fbfd);--r3-ink:var(--nexa-text,#102333);--r3-mute:var(--nexa-muted,#667785);--r3-line:var(--nexa-line,#dbe4ea);--r3-brand:var(--nexa-brand,#087ca7);--r3-brand2:var(--nexa-brand-2,#05a6c7);--r3-ok:var(--nexa-ok,#1b9a68);--r3-warn:var(--nexa-warn,#d98a12);--r3-danger:var(--nexa-danger,#df3d43);
  display:flex;flex-direction:column;gap:10px;color:var(--r3-ink);font-size:14px;line-height:1.35}
 #nexaR3 *{box-sizing:border-box}
 #nexaR3 button{font:inherit;cursor:pointer;border:1px solid var(--r3-line);background:var(--r3-bg);color:var(--r3-ink);border-radius:10px;min-height:44px;padding:0 14px;font-weight:700}
 #nexaR3 button:focus-visible,#nexaR3 input:focus-visible,#nexaR3 textarea:focus-visible{outline:3px solid color-mix(in srgb,var(--r3-brand) 45%,transparent);outline-offset:1px}
 #nexaR3 input,#nexaR3 textarea{width:100%;border:1px solid var(--r3-line);border-radius:10px;background:var(--r3-bg2);color:var(--r3-ink);padding:10px 12px;min-height:44px;font:inherit}
 .r3-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 .r3-title{font-weight:900;letter-spacing:.02em;font-size:15px}
 .r3-chip{font-size:11px;font-weight:800;padding:4px 9px;border-radius:99px;border:1px solid var(--r3-line);color:var(--r3-mute);background:var(--r3-bg2)}
 .r3-chip[data-s="active"]{color:var(--r3-ok);border-color:color-mix(in srgb,var(--r3-ok) 40%,var(--r3-line))}
 .r3-chip[data-s="paused"],.r3-chip[data-s="unavailable"]{color:var(--r3-warn);border-color:color-mix(in srgb,var(--r3-warn) 45%,var(--r3-line))}
 .r3-switch{margin-left:auto;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;font-weight:800;font-size:12px;color:var(--r3-mute);background:none!important;border:0!important}
 .r3-switch i{width:42px;height:24px;border-radius:99px;background:var(--r3-line);position:relative;transition:.15s;flex:none}
 .r3-switch i:after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:.15s;box-shadow:0 1px 3px rgba(0,0,0,.25)}
 .r3-switch[aria-checked="true"] i{background:var(--r3-brand)}.r3-switch[aria-checked="true"] i:after{left:21px}
 .r3-cov{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--r3-mute);font-weight:700}
 .r3-bar{flex:1;height:6px;border-radius:99px;background:var(--r3-line);overflow:hidden}.r3-bar b{display:block;height:100%;background:linear-gradient(90deg,var(--r3-brand),var(--r3-brand2));transition:width .25s}
 .r3-alerts{display:flex;flex-direction:column;gap:8px}
 .r3-alert{border:1px solid color-mix(in srgb,var(--r3-danger) 45%,var(--r3-line));background:color-mix(in srgb,var(--r3-danger) 7%,var(--r3-bg));border-radius:12px;padding:10px 12px;display:grid;gap:4px}
 .r3-alert[data-kind="pending"]{border-color:color-mix(in srgb,var(--r3-warn) 50%,var(--r3-line));background:color-mix(in srgb,var(--r3-warn) 8%,var(--r3-bg))}
 .r3-alert strong{font-size:14px}.r3-alert q{color:var(--r3-mute);font-size:12px;quotes:"“" "”"}.r3-alert .r3-need{font-size:11px;font-weight:800;color:var(--r3-danger)}
 .r3-alert[data-kind="pending"] .r3-need{color:var(--r3-warn)}
 .r3-alert .r3-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 .r3-alert button{min-height:40px;font-size:12.5px}
 .r3-reviewed{font-size:12px;color:var(--r3-mute)}.r3-reviewed summary{cursor:pointer;min-height:32px;display:flex;align-items:center}
 .r3-ess{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
 .r3-ess button{display:grid;gap:2px;text-align:left;padding:8px 10px;min-height:56px;border-radius:12px}
 .r3-ess small{font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:.04em}
 .r3-ess span{font-size:12.5px}
 .r3-ess [data-st="pending"] small{color:var(--r3-warn)}.r3-ess [data-st="informed"] small,.r3-ess [data-st="denied"] small{color:var(--r3-ok)}.r3-ess [data-st="unknown"] small{color:var(--r3-mute)}.r3-ess [data-st="confirm"] small{color:var(--r3-warn)}
 .r3-ess [data-st="pending"],.r3-ess [data-st="confirm"]{border-color:color-mix(in srgb,var(--r3-warn) 50%,var(--r3-line))}
 .r3-ess [aria-current="true"]{box-shadow:0 0 0 2px var(--r3-brand)}
 .r3-focus{border:1px solid color-mix(in srgb,var(--r3-brand) 35%,var(--r3-line));background:var(--r3-bg);border-radius:14px;padding:14px;display:grid;gap:10px;box-shadow:0 6px 18px color-mix(in srgb,var(--r3-brand) 8%,transparent)}
 .r3-tag{font-size:11px;font-weight:900;letter-spacing:.05em;text-transform:uppercase;color:var(--r3-brand)}
 .r3-tag[data-p="critical"]{color:var(--r3-danger)}.r3-tag[data-confirm="1"]{color:var(--r3-warn)}
 .r3-q{font-size:21px;font-weight:900;letter-spacing:-.01em;line-height:1.2}
 .r3-quote{font-size:13px;color:var(--r3-mute);border-left:3px solid var(--r3-warn);padding:2px 0 2px 10px}.r3-quote b{display:block;font-size:11px;color:var(--r3-warn);text-transform:uppercase;letter-spacing:.04em}
 .r3-big{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.r3-big.two{grid-template-columns:repeat(2,minmax(0,1fr))}
 .r3-big button{min-height:56px;font-size:16px;letter-spacing:.02em}
 .r3-big [data-r3="yes"]{border-color:color-mix(in srgb,var(--r3-brand) 55%,var(--r3-line))}
 .r3-temp{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end}.r3-temp label{font-size:12px;font-weight:800;color:var(--r3-mute);display:block;margin-bottom:4px}
 .r3-sec{display:flex;gap:8px;flex-wrap:wrap}.r3-sec button{min-height:44px;font-size:13px;color:var(--r3-mute)}
 .r3-primary{background:var(--r3-brand)!important;border-color:var(--r3-brand)!important;color:#fff!important}
 .r3-msg{font-size:12px;color:var(--r3-mute);min-height:16px}
 .r3-next{display:grid;gap:6px}.r3-next h4,.r3-clar h4{margin:0;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--r3-mute)}
 .r3-next button{display:flex;justify-content:space-between;gap:8px;text-align:left;font-weight:700;font-size:13px;min-height:44px}
 .r3-next em{font-style:normal;font-size:10.5px;font-weight:800;color:var(--r3-mute);white-space:nowrap}.r3-next em[data-p="critical"]{color:var(--r3-danger)}
 .r3-clar{font-size:12.5px;color:var(--r3-mute)}.r3-clar summary{cursor:pointer;min-height:36px;display:flex;align-items:center;font-weight:800;color:var(--r3-ink)}
 .r3-clar ul{margin:4px 0 0;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:6px}.r3-clar li{border:1px solid var(--r3-line);border-radius:99px;padding:3px 10px;background:var(--r3-bg2)}
 .r3-close{border:1px solid var(--r3-line);border-radius:12px;padding:10px 12px;background:var(--r3-bg2);display:grid;gap:4px;font-size:13px}.r3-close strong{font-size:14px}
 .r3-off{border:1px dashed var(--r3-line);border-radius:14px;padding:16px;text-align:center;color:var(--r3-mute);display:grid;gap:10px}
 .r3-off button{justify-self:center}
 .r3-empty{border:1px dashed var(--r3-line);border-radius:14px;padding:16px;color:var(--r3-mute);text-align:center;font-size:13px}
 .r3-toggle-pre{display:flex;align-items:center;gap:10px;width:min(760px,100%);margin:0 0 12px;padding:9px 12px;border:1px solid var(--nexa-line,#dbe4ea);border-radius:12px;background:var(--nexa-surface,#fff)}
 .r3-toggle-pre span{display:flex;flex-direction:column;gap:1px;min-width:0;font-size:11px}.r3-toggle-pre small{font-size:10px;color:var(--nexa-muted,#667785)}
 .r3-toggle-pre .r3-switch{margin-left:auto}
 .r3-tr{display:grid;gap:6px}.r3-tr h4{margin:0;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--nexa-muted,#667785)}
 .r3-tr-box{max-height:230px;overflow:auto;font-size:13px;line-height:1.5;border:1px solid var(--nexa-line,#dbe4ea);border-radius:12px;padding:10px 12px;background:var(--nexa-surface-2,#f8fbfd);color:var(--nexa-text,#102333);white-space:pre-wrap}
 .r3-tr-box:empty:before{content:"A transcrição aparece aqui durante a consulta.";color:var(--nexa-muted,#667785)}
 /* the previous Radar UI keeps running internally but is not displayed */
 body[data-nexa-radar3="1"] #realtimeRadarCard>:not(#nexaR3){display:none!important}
 body[data-nexa-radar3="1"] #realtimeRadarCard{padding:14px!important;background:transparent!important;border:0!important;box-shadow:none!important}
 body[data-nexa-radar3="1"] .nexa-radar-mobile-dock,body[data-nexa-radar3="1"] #nexaRadarStableDock{display:none!important}
 /* desktop: transcript + recording left, ONE operational Radar column right (no more than two columns) */
 @media(min-width:1100px){
  body[data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(400px,470px);gap:14px;align-items:start}
  body[data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body>*{grid-column:1}
  body[data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body>#realtimeRadarCard{grid-column:2;grid-row:1 / span 5;position:sticky;top:78px;align-self:start}
  body[data-nexa-radar3="1"] #nexaFlowLive .nexa-flow-body>.nexa-flow-process-row{grid-column:1 / -1}
 }
 @media(max-width:1099px){
  body[data-nexa-radar3="1"] #realtimeRadarCard{padding:8px 0!important;scroll-margin-bottom:110px}
  #nexaR3{padding-bottom:calc(92px + env(safe-area-inset-bottom))}
  .r3-q{font-size:20px}.r3-ess small{font-size:9.5px}.r3-ess span{font-size:11.5px}
 }
 @media(max-width:420px){.r3-ess{gap:6px}.r3-ess button{padding:7px 8px}}
 `;
 function style(){if($('nexaR3Style'))return;const s=doc.createElement('style');s.id='nexaR3Style';s.textContent=CSS;doc.head.appendChild(s)}
 // ---------------------------------------------------------------- derivation (read only)
 const labelOf=c=>{try{return root.NexaRadarEngine?.concepts?.[c]?.label||''}catch{return''}};
 function conceptLabel(item){return item.label||labelOf(item.concept)||item.question||item.concept}
 function ledgerOf(id){return (api()?.state?.ledger||{})[id]||null}
 function essentialState(concept){
  const st=api().state,conf=(st.confirm||[]).find(i=>i.concept===concept),led=ledgerOf(concept),clar=(st.clarified||[]).find(c=>c.id===concept);
  if(conf)return{k:'confirm',t:'A confirmar'};
  if(led){
   if(led.action==='does_not_know'||/n[aã]o sabe/i.test(String(led.value||'')))return{k:'unknown',t:'Não sabe'};
   if(led.action==='answer')return/^n[aã]o\b/i.test(String(led.value||'').trim())&&!/n[aã]o sabe/i.test(String(led.value||''))?{k:'denied',t:'Negado'}:{k:'informed',t:'Informado'};
  }
  if(clar)return clar.state==='known_absent'?{k:'denied',t:'Negado'}:{k:'informed',t:'Informado'};
  return{k:'pending',t:'Pendente'};
 }
 function queue(){
  const st=api().state,items=(st.items||[]).filter(i=>i.status!=='asked'),conf=items.filter(i=>i.status==='confirm'),open=items.filter(i=>i.status!=='confirm');
  const rank=i=>(i.status==='confirm'?-1:PR[i.priority]??2);
  const ess=open.filter(i=>ESS_IDS.has(i.concept)),rest=open.filter(i=>!ESS_IDS.has(i.concept));
  const base=[...conf.filter(i=>!ESS_IDS.has(i.concept)),...rest.filter(i=>(PR[i.priority]??2)<=1),...ess,...rest.filter(i=>(PR[i.priority]??2)>1)];
  const confEss=conf.filter(i=>ESS_IDS.has(i.concept));
  const all=[...confEss,...base].filter((i,k,a)=>a.findIndex(x=>x.id===i.id)===k);
  const fresh=all.filter(i=>!skipped.has(i.id)),later=all.filter(i=>skipped.has(i.id));
  return[...fresh,...later];
 }
 function coverage(){
  const st=api().state,led=st.ledger||{};
  const act=id=>(led[id]||{}).action;
  const clar=(st.clarified||[]).filter(c=>act(c.id)!=='does_not_know').length;
  const items=(st.items||[]).filter(i=>!['not_applicable','dismissed','evaluated'].includes(act(i.id)));
  const unknownAnswered=Object.entries(led).filter(([id,e])=>e&&e.action==='does_not_know'&&!items.some(i=>i.id===id)).length;
  const d=clar+items.length+unknownAnswered;
  return{clarified:clar,total:d,pct:d?Math.round(clar/d*100):0};
 }
 function alertsView(){
  const st=api().state,active=(st.alerts||[]).map(a=>({...a,_k:'active'})),pend=(st.reviewAlerts||[]).map(a=>({...a,_k:'pending'}));
  let reviewed=[];try{reviewed=(api().snapshot().alertJournal||[]).filter(a=>a.status==='reviewed')}catch{}
  return{active,pend,reviewed};
 }
 // ---------------------------------------------------------------- render
 function setHtml(id,html){const el=$(id);if(!el)return;if(lastHtml[id]===html)return;lastHtml[id]=html;el.innerHTML=html}
 function editingNow(){const f=$('r3Focus');if(!f)return false;const a=doc.activeElement;if(a&&f.contains(a)&&(a.matches('input,textarea')))return true;return [...f.querySelectorAll('input,textarea')].some(x=>String(x.value||'').trim())}
 function statusOf(st){if(st.radarEnabled===false||!gate().isOn())return['off','Desligado'];const ts=st.transcriptStatus,remote=st.remote?.status;
  if(root.nexaRadarTransport?.paused?.())return['paused','Pausado'];if(ts==='unavailable'||ts==='stale'||remote==='unavailable')return['unavailable','Indisponível'];return['active','Ativo']}
 function headHtml(st,cov){const[s,t]=statusOf(st),on=s!=='off';
  return `<div class="r3-head"><span class="r3-title">Radar clínico</span><span class="r3-chip" data-s="${s}" role="status">${t}</span>
   <button type="button" class="r3-switch" role="switch" aria-checked="${on}" data-r3="switch" aria-label="Radar clínico nesta consulta"><i></i><span>${on?'Ligado':'Desligado'}</span></button></div>
   ${on?`<div class="r3-cov"><span>${cov.clarified} de ${cov.total} aspectos esclarecidos — ${cov.pct}%</span><div class="r3-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${cov.pct}"><b style="width:${cov.pct}%"></b></div></div>`:''}`}
 function alertHtml(v){
  const card=(a,kind)=>{const lab=esc(labelOf(a.concept)||a.label||a.question||a.concept),q=(a.evidence||[])[0],open=openAlert===a.id;
   const need=kind==='pending'?'Alerta não revisado — necessita revisão':'Necessita avaliação clínica';
   const related=(a.related||[]).find(id=>(api().state.items||[]).some(i=>i.id===id&&i.status!=='asked'));
   return `<div class="r3-alert" role="alert" data-kind="${kind}" data-alert="${esc(a.id)}"><strong>${lab}${kind==='pending'?' — não revisado':''}</strong>
    ${q?`<q>${esc(String(q.quote||'').slice(0,160))}</q>`:''}<span class="r3-need">${need}</span>
    <div class="r3-row">${kind==='active'?(related?`<button type="button" data-r3="evaluate" data-q="${esc(related)}">Avaliar agora</button>`:''):`<button type="button" data-r3="review-open" data-a="${esc(a.id)}">Revisar</button>`}</div>
    ${open&&kind==='pending'?`<div class="r3-row"><input type="text" maxlength="240" data-r3="review-reason" aria-label="Justificativa da revisão (mínimo 12 caracteres)" placeholder="Justificativa da revisão (mín. 12 caracteres)"><button type="button" class="r3-primary" data-r3="review-save" data-a="${esc(a.id)}">Registrar revisão</button></div>`:''}
   </div>`};
  const rev=v.reviewed.length?`<details class="r3-reviewed"><summary>${v.reviewed.length} alerta(s) revisado(s) — revisão não significa condição resolvida</summary>${v.reviewed.map(a=>`<div>• ${esc(labelOf(a.concept)||a.concept)} — ${esc(a.reason||'')}</div>`).join('')}</details>`:'';
  return v.active.map(a=>card(a,'active')).join('')+v.pend.map(a=>card(a,'pending')).join('')+rev;
 }
 function essHtml(st){
  return ESS.map(([c,l])=>{const s=essentialState(c),item=(st.items||[]).find(i=>i.concept===c);const target=item?item.id:c;
   return `<button type="button" data-r3="ess" data-c="${c}" data-q="${esc(target)}" data-st="${s.k}" ${focusId===target?'aria-current="true"':''} aria-label="${esc(l)}: ${s.t}"><small>${s.t}</small><span>${esc(l.replace('Medicamentos de uso contínuo','Medicamentos contínuos'))}</span></button>`}).join('');
 }
 function focusHtml(item,st){
  if(!item)return `<div class="r3-empty">${(st.hasContext?'Sem perguntas abertas no momento. O Radar acompanha a conversa.':'O Radar começa a sugerir perguntas quando houver contexto da consulta.')}</div>`;
  const core=ESS_IDS.has(item.concept),confirm=item.status==='confirm',contra=item.category==='contradiction',fever=item.concept==='temperature';
  const tag=confirm?(contra?'Contradição — confirmar':conceptLabel(item).toUpperCase()+' — A CONFIRMAR'):(item.priority==='critical'?'Prioridade crítica':item.priority==='high'?'Prioridade alta':'Pergunta em foco');
  const q=(item.evidence||[]).find(e=>e&&e.quote),ev=st.evidenceStates?.[item.concept];
  const quote=confirm&&q?`<div class="r3-quote"><b>${esc(ev?.label||(q.attribution?.source==='companion'?'Relato de acompanhante':'Origem a confirmar'))}</b>“${esc(String(q.quote).slice(0,220))}”</div>`:'';
  let main='';
  if(confirm&&contra)main=`<textarea data-r3="comp" rows="2" maxlength="400" aria-label="Retificação médica com justificativa" placeholder="Retificação médica com justificativa (mín. 12 caracteres)"></textarea>`;
  else if(confirm&&core)main=`<div class="r3-big"><button type="button" data-r3="v" data-v="Não">${item.concept==='allergies'?'Confirmar ausência':'Confirmar ausência'}</button><button type="button" data-r3="detail" data-prefix="">${item.concept==='allergies'?'Informar alergia':'Informar'}</button><button type="button" data-r3="v" data-v="Não sabe informar">Não sabe</button></div><input type="text" data-r3="comp" maxlength="400" hidden aria-label="Descrição" placeholder="Descreva o que foi confirmado">`;
  else if(core)main=`<div class="r3-big"><button type="button" data-r3="detail" data-prefix="" class="r3-yes">SIM — descrever</button><button type="button" data-r3="v" data-v="Não">NÃO</button><button type="button" data-r3="v" data-v="Não sabe informar">Não sabe</button></div><input type="text" data-r3="comp" maxlength="400" hidden aria-label="Descrição" placeholder="${item.concept==='medicines'?'Nome, dose, frequência, contínuo/pontual, suspenso':item.concept==='allergies'?'Substância e reação':'Qual condição'}">`;
  else if(fever)main=`<div class="r3-temp"><div><label for="r3Temp">Temperatura, se aferida (°C)</label><input id="r3Temp" type="text" inputmode="decimal" autocomplete="off" maxlength="5" data-r3="temp" placeholder="38,5"></div><button type="button" class="r3-primary" data-r3="temp-save">Registrar</button></div>
    <button type="button" data-r3="v" data-v="Febre referida, temperatura não aferida">Febre referida — não aferida</button>`;
  else if(item.answerType==='boolean')main=`<div class="r3-big"><button type="button" data-r3="v" data-v="Sim" data-yes="1">SIM</button><button type="button" data-r3="v" data-v="Não">NÃO</button><button type="button" data-r3="s" data-a="not_applicable" data-v="Não se aplica">NSA</button></div><input type="text" data-r3="comp" maxlength="400" aria-label="Complemento" placeholder="Complemento (local, intensidade, duração…)">`;
  else main=`<input type="text" data-r3="comp" maxlength="400" aria-label="Resposta" placeholder="Resposta (valor, achado, observação)"><div class="r3-sec"><button type="button" class="r3-primary" data-r3="save">Registrar</button></div>`;
  const unk=(!core&&!confirm)?`<button type="button" data-r3="s" data-a="does_not_know" data-v="Não sabe">Não sabe</button>`:'';
  const save=(!confirm&&!core&&!fever&&item.answerType==='boolean')?`<button type="button" class="r3-primary" data-r3="save">Salvar complemento</button>`:(confirm&&contra?`<button type="button" class="r3-primary" data-r3="save">Registrar retificação</button>`:'');
  return `<div class="r3-tag" data-p="${esc(item.priority)}" data-confirm="${confirm?1:0}">${esc(tag)}</div><div class="r3-q" id="r3Q">${esc(item.question)}</div>${quote}${main}
   <div class="r3-sec">${save}${unk}<button type="button" data-r3="skip">Avançar sem responder</button><button type="button" data-r3="undo" ${undoable?'':'disabled'}>Desfazer</button></div><div class="r3-msg" role="status" aria-live="polite" id="r3Msg"></div>`;
 }
 function nextHtml(q,cur){
  const rest=q.filter(i=>i.id!==cur?.id).slice(0,3);if(!rest.length)return'';
  return `<h4>Próximas</h4>`+rest.map(i=>`<button type="button" data-r3="pick" data-q="${esc(i.id)}"><span>${esc(i.question)}</span><em data-p="${esc(i.priority)}">${i.status==='confirm'?'a confirmar':i.priority==='critical'?'crítica':i.priority==='high'?'alta':''}</em></button>`).join('');
 }
 function clarHtml(st){
  const list=(st.clarified||[]);const unk=Object.entries(st.ledger||{}).filter(([,e])=>e&&e.action==='does_not_know').length;
  if(!list.length&&!unk)return'';
  return `<details class="r3-clar"><summary>Esclarecidos (${list.length})${unk?` · ${unk} não sabe`:''}</summary><ul>${list.map(c=>`<li>${esc(c.label||labelOf(c.id)||c.id)}${c.state==='known_absent'?' — negado':''}${c.temporal==='prior'?' — prévio':c.temporal==='resolved'?' — resolvido':''}</li>`).join('')}</ul></details>`;
 }
 function closeHtml(st,cov){
  if(st.transcriptStatus!=='stopped')return'';
  const pend=(st.items||[]).filter(i=>i.status!=='asked').length,crit=(st.items||[]).filter(i=>i.status!=='asked'&&(i.redFlag||i.priority==='critical')).length,al=(st.alerts||[]).length+(st.reviewAlerts||[]).length;
  return `<div class="r3-close" role="status"><strong>Resumo da consulta</strong><span>${cov.clarified} esclarecidos · ${pend} pendentes${crit?` (${crit} críticas)`:''}</span><span>${al?al+' alerta(s) ainda não revisado(s)':'Nenhum alerta pendente de revisão'}</span><span class="r3-msg">A finalização não é bloqueada por pendências.</span></div>`;
 }
 function render(){
  style();const host=ensureRoot();if(!host||!api())return;
  const sc=String(api().state?.encounter||'');if(sc!==scope){$('r3Focus')?.replaceChildren();scope=sc;focusId=null;manual=false;seenConf=new Set();skipped=new Set();openAlert=null;lastHtml={}}
  const st=api().state,on=st.radarEnabled!==false&&gate().isOn(),cov=coverage();
  setHtml('r3Head',headHtml(st,cov));
  doc.body.dataset.nexaRadar3State=on?'on':'off';
  if(!on){['r3Alerts','r3Ess','r3Next','r3Clar','r3Close'].forEach(id=>setHtml(id,''));const f=$('r3Focus');if(f&&!f.dataset.off){f.innerHTML=`<div class="r3-off"><span>Radar desligado nesta consulta. A gravação, a transcrição final e o prontuário seguem normalmente.</span><button type="button" class="r3-primary" data-r3="switch">Ligar Radar</button></div>`;f.dataset.off='1';lastHtml.r3Focus=null}return}
  const f=$('r3Focus');if(f&&f.dataset.off){delete f.dataset.off;lastHtml.r3Focus=null}
  const v=alertsView(),q=queue();
  setHtml('r3Alerts',alertHtml(v));setHtml('r3Ess',essHtml(st));
  const editing=editingNow();
  const fresh=q.find(i=>i.status==='confirm'&&!seenConf.has(i.id));q.forEach(i=>{if(i.status==='confirm')seenConf.add(i.id)});
  if(fresh&&!editing&&!manual){focusId=fresh.id;lastHtml.r3Focus=null}   /* new ambiguity/contradiction takes the focus once; never while typing or after a deliberate choice */
  let cur=q.find(i=>i.id===focusId);
  if(!cur&&!(editing&&focusId)){cur=q[0]||null;focusId=cur?cur.id:null;manual=false}
  if(!editing||!f.innerHTML){const html=focusHtml(cur,st)+(undoable?'<!--u-->':'');if(lastHtml.r3Focus!==html){lastHtml.r3Focus=html;f.innerHTML=html}}
  setHtml('r3Next',nextHtml(q,cur));setHtml('r3Clar',clarHtml(st));setHtml('r3Close',closeHtml(st,cov));
 }
 // ---------------------------------------------------------------- root + interactions
 function ensureRoot(){
  const card=$('realtimeRadarCard');if(!card)return null;let h=$('nexaR3');
  if(!h){h=doc.createElement('section');h.id='nexaR3';h.setAttribute('aria-label','Radar clínico');
   h.innerHTML='<div id="r3Head"></div><div class="r3-alerts" id="r3Alerts"></div><div class="r3-ess" id="r3Ess" role="group" aria-label="Pendências essenciais"></div><div class="r3-focus" id="r3Focus" aria-live="off"></div><div class="r3-next" id="r3Next"></div><div class="r3-clar" id="r3Clar"></div><div id="r3Close"></div>';
   card.prepend(h);doc.body.dataset.nexaRadar3='1';h.addEventListener('click',onClick);h.addEventListener('input',()=>{});
  }
  return h;
 }
 const say=t=>{const m=$('r3Msg');if(m)m.textContent=t};
 function currentItem(){return (api().state.items||[]).find(i=>i.id===focusId)||null}
 function answer(value,action='answer'){
  const it=currentItem();if(!it)return;
  try{const ok=api().respond(it.id,value,action);if(ok===false){say('Resposta não aceita para esta pergunta.');return}
   $('r3Focus')?.replaceChildren();
   undoable=true;focusId=null;manual=false;lastHtml.r3Focus=null;render();
  }catch(e){say(String(e&&e.message||'Resposta não aceita.'))}
 }
 function onClick(e){
  const b=e.target.closest('[data-r3]');if(!b||b.disabled)return;const k=b.dataset.r3;
  if(k==='switch'){const on=gate().isOn();gate().set(!on,{mid:true});lastHtml={};render();return}
  if(!api()||!gate().isOn())return;
  const comp=$('r3Focus')?.querySelector('[data-r3="comp"]');
  if(k==='ess'||k==='pick'||k==='evaluate'){const id=b.dataset.q;if((api().state.items||[]).some(i=>i.id===id)){focusId=id;manual=true;skipped.delete(id);lastHtml.r3Focus=null;render();$('r3Focus')?.querySelector('input,textarea,button')?.focus({preventScroll:true})}else if(k==='ess'){say('')}return}
  if(k==='v'){let v=b.dataset.v;const t=String(comp?.value||'').trim();if(t&&b.dataset.yes)v='Sim, '+t;answer(v);return}
  if(k==='s'){answer(b.dataset.v,b.dataset.a);return}
  if(k==='detail'){if(comp){comp.hidden=false;comp.focus({preventScroll:true});let s=$('r3Focus').querySelector('[data-r3="save"]');if(!s){s=doc.createElement('button');s.type='button';s.className='r3-primary';s.dataset.r3='save';s.textContent='Registrar';$('r3Focus').querySelector('.r3-sec').prepend(s)}}return}
  if(k==='save'){const t=String(comp?.value||'').trim();if(!t){say('Digite o complemento.');comp?.focus();return}answer(t);return}
  if(k==='temp-save'){const raw=String($('r3Temp')?.value||'').trim().replace(',','.');if(!/^\d{2}(\.\d)?$/.test(raw)){say('Informe a temperatura em °C (ex.: 38,5).');$('r3Temp')?.focus();return}const n=Number(raw);if(n<30||n>45){say('Valor fora do intervalo plausível (30–45 °C).');return}answer('Febre aferida: '+raw.replace('.',',')+' °C');return}
  if(k==='skip'){$('r3Focus')?.querySelectorAll('input,textarea').forEach(x=>{x.value=''});if(focusId){skipped.add(focusId);focusId=null;manual=false;lastHtml.r3Focus=null;render()}return}
  if(k==='undo'){try{const ok=api().undoLast();undoable=false;lastHtml.r3Focus=null;focusId=null;render();if(ok===false)say('Nada para desfazer.')}catch{}return}
  if(k==='review-open'){openAlert=b.dataset.a;lastHtml.r3Alerts=null;render();$('r3Alerts').querySelector('[data-r3="review-reason"]')?.focus();return}
  if(k==='review-save'){const inp=$('r3Alerts').querySelector('[data-r3="review-reason"]');const ok=api().reviewAlert(b.dataset.a,String(inp?.value||''));if(ok===false){inp?.focus();return}openAlert=null;lastHtml={};render();return}
 }
 // ---------------------------------------------------------------- pre-consultation switch (next to the consent; independent of it)
 function mountPreToggle(){
  const consent=$('nexaUnifiedConsent');if(!consent||$('r3PreToggle')||!gate())return;
  const w=doc.createElement('div');w.id='r3PreToggle';w.className='r3-toggle-pre';
  const on=gate().preferenceFor();
  w.innerHTML=`<span><strong>Utilizar Radar clínico nesta consulta</strong><small>Independente do consentimento. A sua escolha é lembrada para a próxima consulta.</small></span><button type="button" class="r3-switch" role="switch" aria-checked="${on}" data-r3pre="1" aria-label="Utilizar Radar clínico nesta consulta"><i></i><span>${on?'Ligado':'Desligado'}</span></button>`;
  consent.after(w);
  w.addEventListener('click',e=>{const b=e.target.closest('[data-r3pre]');if(!b)return;const next=b.getAttribute('aria-checked')!=='true';gate().set(next,{persist:true,mid:!!root.nexaRadarTransport?.recording?.()});syncPre()});
 }
 function syncPre(){const b=doc.querySelector('#r3PreToggle [data-r3pre]');if(!b||!gate())return;const on=gate().isOn();b.setAttribute('aria-checked',String(on));const s=b.querySelector('span');if(s)s.textContent=on?'Ligado':'Desligado';const cap=gate().capability('radar');b.disabled=!cap}
 // ---------------------------------------------------------------- live transcript (read only; left column on desktop)
 function mountTranscript(){
  if($('r3Transcript'))return;const anchor=doc.querySelector('#nexaFlowLive .rec-zone')?.closest('.card')||doc.querySelector('#nexaFlowLive .rec-zone');if(!anchor)return;
  const t=doc.createElement('div');t.id='r3Transcript';t.className='card r3-tr';t.innerHTML='<h4>Transcrição em tempo real</h4><div class="r3-tr-box" id="r3TrBox" tabindex="0" aria-label="Transcrição em tempo real"></div>';anchor.after(t);
 }
 let lastTr='';
 function syncTranscript(){const box=$('r3TrBox');if(!box)return;const tx=root.nexaRadarTransport?root.nexaRadarTransport.transcript():'';if(tx===lastTr)return;lastTr=tx;const atEnd=box.scrollTop+box.clientHeight>=box.scrollHeight-24;box.textContent=tx;if(atEnd)box.scrollTop=box.scrollHeight}
 function tick(){try{mountPreToggle();mountTranscript();syncPre();syncTranscript()}catch{}}
 function boot(){
  if(!api()||!gate()||!$('realtimeRadarCard')){setTimeout(boot,300);return}
  style();root.addEventListener('nexa:radar-state',()=>{try{render()}catch(e){console.warn('radar3',e)}});root.addEventListener('nexa:radar-enabled',()=>{lastHtml={};try{render();syncPre()}catch{}});
  root.addEventListener('nexa:consultation-reset',()=>{undoable=false;focusId=null;manual=false;seenConf=new Set();skipped=new Set();openAlert=null;lastHtml={};lastTr='';setTimeout(()=>{try{render();syncPre()}catch{}},0)});
  root.addEventListener('nexa:continuous-soap-mounted',()=>setTimeout(tick,0));
  render();tick();setInterval(tick,1000);
 }
 root.nexaRadar3=Object.freeze({render,coverage:()=>coverage(),queue:()=>queue().map(i=>i.id),essentialState});
 if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})(window);
