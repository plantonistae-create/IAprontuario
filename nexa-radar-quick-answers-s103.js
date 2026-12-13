/* NEXA Radar quick answers S10.3 — one-tap answers on the focused question of the fast (PS) view: SIM / NÃO / NSA / NÃO SABE / complemento.
 * Separate from the presentation-only dynamic focus module (v18.16 stays untouched): this module only injects a strip after the focused question and
 * delegates EVERY answer to window.nexaRadar.respond (same validation, ledger, undo, alert journal and capture as the full list).
 * NSA and NÃO SABE are status-only actions (never a negative finding); essentials (comorbidades, alergias, medicamentos) and contradictions still require a written answer;
 * fever offers "referida (não aferida)" / "aferida (°C)" and never invents a temperature. */
(()=>{
'use strict';
if(window.nexaRadarQuickAnswersS103)return;
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ESSENTIAL=new Set(['comorbidities','allergies','medicines']);
const drafts=new Map();   // item id -> {value,placeholder,prefix,focus}: typed text survives re-renders of the focus card OF THE SAME CONSULTATION ONLY
// S10.3c: drafts are scoped to the consultation. The controller issues a fresh encounter UUID on every reset (new consultation, logout/login, physician switch), so a changed scope
// (or an explicit reset event) discards every draft AND the already rendered strip: a half-typed complement or temperature prefix can never reach the next consultation/physician.
const scopeNow=()=>String(window.nexaRadar?.state?.encounter||'');
let scope=scopeNow();
function dropAll(){drafts.clear();document.querySelectorAll('.nexa-quick18160').forEach(n=>n.remove());}
function sync(){const s=scopeNow();if(s!==scope){scope=s;dropAll();}}
const btn=(label,attrs,cls='')=>'<button type="button" class="nexa-quick-btn18160 '+cls+'" '+attrs+'>'+label+'</button>';
function itemOf(id){return window.nexaRadar?.state?.items?.find(i=>i.id===id)||null}
function markup(i){
  const core=ESSENTIAL.has(i.concept),contradiction=i.category==='contradiction'||i.status==='confirm';
  let main='';
  if(contradiction)main='';
  else if(i.concept==='fever')main=btn('Sim · referida (não aferida)','data-quick="answer" data-value="Febre referida, temperatura não aferida"')+btn('Sim · aferida (°C)','data-quick="detail" data-placeholder="Temperatura aferida (°C)" data-prefix="Febre aferida: "')+btn('Não','data-quick="answer" data-value="Não"');
  else if(core)main=btn('Sim — descrever','data-quick="detail" data-placeholder="Descreva o histórico confirmado" data-prefix=""')+btn('Não','data-quick="answer" data-value="Não"');
  else if(i.answerType==='boolean')main=btn('Sim','data-quick="answer" data-value="Sim"')+btn('Não','data-quick="answer" data-value="Não"');
  const unknown=core||contradiction?btn('Não sabe','data-quick="answer" data-value="Não sabe informar"'):btn('Não sabe','data-quick="status" data-action="does_not_know" data-value="Não sabe"');
  const nsa=core||contradiction?'':btn('NSA','data-quick="status" data-action="not_applicable" data-value="Não se aplica" title="Não se aplica" aria-label="Não se aplica"');
  return main+unknown+nsa+'<span class="nexa-quick-input-wrap18160"><input type="text" class="nexa-quick-input18160" maxlength="400" aria-label="Complemento" placeholder="'+(contradiction?'Retificação médica com justificativa':'Complemento (intensidade, local, duração…)')+'">'+btn('Registrar','data-quick="save"','nexa-quick-save18160')+'</span><small class="nexa-quick-msg18160" role="status"></small>';
}
function ensure(){
  sync();
  const host=$('nexaFocusQuestions18160');if(!host)return;
  const q=host.querySelector('.nexa-focus-question18160[data-focus-item]'),id=q?.dataset.focusItem;
  const strip=host.querySelector('.nexa-quick18160');
  if(!q||!id){strip?.remove();return}
  if(strip&&strip.dataset.quickFor===id)return;
  strip?.remove();const item=itemOf(id);if(!item)return;
  const box=document.createElement('div');box.className='nexa-quick18160';box.dataset.quickFor=id;box.setAttribute('role','group');box.setAttribute('aria-label','Respostas rápidas');box.innerHTML=markup(item);
  q.after(box);
  const d=drafts.get(id),input=box.querySelector('.nexa-quick-input18160');if(d&&input){input.value=d.value||'';if(d.placeholder)input.placeholder=d.placeholder;input.dataset.prefix=d.prefix||'';if(d.focus)input.focus({preventScroll:true})}
}
function respond(b){
  sync();
  const box=b.closest('.nexa-quick18160'),id=box?.dataset.quickFor,api=window.nexaRadar,input=box?.querySelector('.nexa-quick-input18160'),msg=box?.querySelector('.nexa-quick-msg18160');
  if(!box||!id||!api)return;const say=t=>{if(msg)msg.textContent=t};
  const kind=b.dataset.quick,comp=String(input?.value||'').trim();
  try{
    if(kind==='detail'){input.placeholder=b.dataset.placeholder||input.placeholder;input.dataset.prefix=b.dataset.prefix||'';drafts.set(id,{value:input.value,placeholder:input.placeholder,prefix:input.dataset.prefix,focus:true});input.focus();say('Digite e toque em Registrar.');return}
    let value,action='answer';
    if(kind==='save'){if(!comp){say('Digite o complemento.');input?.focus();return}value=(input.dataset.prefix||'')+comp}
    else if(kind==='status'){action=b.dataset.action;value=b.dataset.value}
    else{value=b.dataset.value;if(comp&&/^sim$/i.test(value))value='Sim, '+comp}
    const ok=api.respond(id,value,action);
    if(ok===false){say('Resposta não aceita para esta pergunta.');return}
    drafts.delete(id);say('Registrado. É possível desfazer em Riscos e alertas › Desfazer.');
  }catch(e){say(String(e&&e.message||'Resposta não aceita.'))}
}
document.addEventListener('click',e=>{const b=e.target.closest?.('.nexa-quick18160 button[data-quick]');if(b&&!b.disabled){e.preventDefault();respond(b)}});
document.addEventListener('input',e=>{sync();const t=e.target;if(t?.classList?.contains('nexa-quick-input18160')){const id=t.closest('.nexa-quick18160')?.dataset.quickFor;if(id)drafts.set(id,{value:t.value,placeholder:t.placeholder,prefix:t.dataset.prefix||'',focus:document.activeElement===t})}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target?.classList?.contains('nexa-quick-input18160')){e.preventDefault();const save=e.target.closest('.nexa-quick18160')?.querySelector('[data-quick="save"]');if(save)respond(save)}});
function boot(){
  let queued=false;const run=()=>{queued=false;try{ensure()}catch{}};
  const schedule=()=>{if(!queued){queued=true;requestAnimationFrame(run)}};
  new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  window.addEventListener('nexa:consultation-reset',()=>{scope=scopeNow();dropAll();schedule();});   // immediate, before the next animation frame
  for(const n of ['nexa:radar-state','pageshow'])window.addEventListener(n,schedule);
  schedule();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
window.nexaRadarQuickAnswersS103=Object.freeze({ensure,markup,draftCount:()=>drafts.size});
})();
