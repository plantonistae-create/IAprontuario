/* Fechar o dia: contagem local, independente da auditoria e da sincronização clínica. */
(()=>{
'use strict';
const fields={queixa_principal:'Queixa',hda:'HDA',comorbidades:'Comorbidades',antecedentes:'Antecedentes',medicacoes:'Medicações',alergias:'Alergias',exame_fisico:'Exame',hipotese_diagnostica:'Avaliação',conduta:'Plano'};
const DB='nexa-fechar-dia',STORE='dias',total='atendimentos';
const owner=()=>window.currentProf?.clinical_access?String(window.currentProf.id||''):'';
const day=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const today=()=>day(new Date());
const cutoff=()=>{const d=new Date();d.setDate(d.getDate()-30);return day(d)};
// Entre números a pontuação muda o sentido (2,5 mg e 25 mg; 12/8 e 128): ali ela conta.
const norm=s=>String(s??'').normalize('NFC').toLocaleLowerCase('pt-BR').replace(/(\d)[\s]*([\p{P}\s])[\s]*(?=\d)/gu,(_,n,p)=>n+(p===','||p==='.'?'¤':p.trim()?'¦':'¬')).replace(/[\s\p{P}]+/gu,'');
if(typeof module==='object'&&module.exports){module.exports={norm};return}
const local=()=>window.nexaLocalSealS93;
const open=()=>local().openAux(DB,STORE,'id',[]);
const tx=fn=>local().auxTx(open,STORE,'readwrite',fn);
const validRow=row=>!!row?.marks&&Object.values(row.marks).every(Array.isArray);
let queue=Promise.resolve(),key,lastPruned;
function run(fn){const p=queue.then(fn).catch(()=>null);queue=p;return p}
// A chave HMAC não exportável fica neste navegador. Cada dia, conta e campo
// tem uma marca independente: nem os campos do mesmo atendimento são ligados no disco.
async function deviceKey(){
 if(key)return key;
 const candidate=await crypto.subtle.generateKey({name:'HMAC',hash:'SHA-256'},false,['sign']);
 let selected;
 await tx(s=>{const r=s.get('key');r.onsuccess=()=>{selected=r.result?.key||candidate;if(!r.result)s.put({id:'key',key:selected})}});
 key=selected;return key;
}
async function mark(...parts){
 const bytes=await crypto.subtle.sign('HMAC',await deviceKey(),new TextEncoder().encode(JSON.stringify(parts)));
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
async function prune(){
 const date=today();if(lastPruned===date)return;
 const min=cutoff();
 await tx(s=>{const r=s.getAll();r.onsuccess=()=>{for(const row of r.result)if(row.day&&row.day<min)s.delete(row.id)}});
 lastPruned=date;
}
function record(who,id,date,field){
 if(!who||!id)return;
 return run(async()=>{
  await prune();const dateKey=await date;if(dateKey<cutoff())return;
  const rowId=await mark('dia',who,dateKey),attendance=await mark(total,who,dateKey,id);
  const correction=field?await mark(field,who,dateKey,id):null;
  await tx(s=>{const r=s.get(rowId);r.onsuccess=()=>{
   const row=r.result||{id:rowId,day:dateKey,marks:{}};
   if(!validRow(row))return;
   for(const [name,token] of [[total,attendance],[field,correction]]){
    if(!token)continue;
    const list=row.marks[name]??=[];if(!list.includes(token))list.push(token);
   }
   s.put(row);
  }});
 });
}
function checkpoint(who,id,createdAt){
 try{if(who===owner()&&day(new Date(createdAt))===today())void record(who,id,today())}catch{}
}
function baseline(meta,field){
 const original=meta?.originalNexaFields;
 if(!original||meta.sem_ia)return null;
 if(field==='hipotese_diagnostica'){
  const automatic=meta.assessment_reviews?.find(x=>['spoken_assessment_recognized','complaint_symptoms_prefilled'].includes(x.action));
  if(automatic)return automatic.itens.map(x=>x.nome).join('\n');
 }
 const value=original[field]??'';
 if(['exame_fisico','conduta'].includes(field)&&!norm(value))return null;
 return value;
}
function scope(){
 const who=owner(),meta=window.lastProcessedMeta;
 if(!who||!meta)return null;
 const id=window.nexaEncounterAutosave18101?.currentEncounterId?.();
 return id?{who,id,meta}:null;
}
function same(a,b){return a&&b&&a.who===b.who&&a.id===b.id&&a.meta===b.meta}
// O dia do atendimento é o da criação do rascunho, inclusive após recuperação.
// Se ainda não houver um rascunho legível, usa a data da geração ou da edição.
async function encounterDay(context){
 const fallback=new Date(context.meta.consentRecordedAt||Date.now());
 try{
  const row=await window.nexaEncounterAutosave18101?.get?.(context.id);
  const created=new Date(row?.created_at);
  if(row?.owner_user_id===context.who&&Number.isFinite(created.getTime()))return day(created);
 }catch{}
 return Number.isFinite(fallback.getTime())?day(fallback):today();
}
function correction(context,field,before,after){
 if(!context||!Object.hasOwn(fields,field))return;
 const base=baseline(context.meta,field);
 if(base!==null&&norm(before)!==norm(after)&&norm(base)!==norm(after))
  return record(context.who,context.id,encounterDay(context),field);
}
// Chamado apenas por uma ação explícita de edição do médico (ex.: botões de avaliação).
function edited(field,before,after){try{void correction(scope(),field,before,after)}catch{}}
let focused,pending;
function fieldOf(node){
 if(node?.tagName!=='TEXTAREA')return '';
 const field=node.id==='conductRecordText'?'conduta':node.closest('.field[data-key]')?.dataset.key;
 return Object.hasOwn(fields,field)?field:'';
}
function finish(){
 const edit=pending;pending=null;
 try{if(edit&&same(edit.context,scope()))void correction(edit.context,edit.field,edit.before,edit.after)}catch{}
}
// O texto durante a digitação pode ficar incompleto. Compara quando o médico termina
// de editar o campo, e ignora eventos sintéticos de preenchimento/normalização.
document.addEventListener('focusin',e=>{try{
 const field=fieldOf(e.target);focused=field?{node:e.target,context:scope(),before:e.target.value}:null;
}catch{}},true);
document.addEventListener('input',e=>{try{
 const field=fieldOf(e.target);if(!e.isTrusted||!field)return;
 const context=scope();if(!context)return;
 if(pending&&(pending.node!==e.target||!same(pending.context,context)))finish();
 if(!pending){const before=focused?.node===e.target&&same(focused.context,context)?focused.before:baseline(context.meta,field);pending={node:e.target,context,field,before}}
 pending.after=e.target.value;
}catch{}},true);
for(const type of ['change','focusout'])document.addEventListener(type,e=>{
 if(!e.isTrusted)return;
 if(pending?.node===e.target){finish();if(focused?.node===e.target)focused.before=e.target.value}
 if(type==='focusout'&&focused?.node===e.target)focused=null;
},true);
for(const type of ['nexa:consultation-reset','nexa:commercial-account'])window.addEventListener(type,()=>{pending=null;focused=null});
window.addEventListener('pagehide',finish);
function cleanup(){void run(prune)}
window.addEventListener('focus',cleanup);
window.addEventListener('nexa:commercial-account',cleanup);
document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();else cleanup()});
// Também limpa dias de contas que já saíram, ao voltar a usar o aparelho.
cleanup();
window.setInterval?.(cleanup,60*60*1000);
async function summary(){
 finish();const who=owner(),date=today();if(!who)return null;
 const result=await run(async()=>{
  await prune();
  const rowId=await mark('dia',who,date),row=await tx(s=>s.get(rowId));
  if(row&&!validRow(row))return null;
  const list=Object.entries(fields).map(([k,label])=>({label,count:row?.marks[k]?.length||0})).filter(x=>x.count).sort((a,b)=>b.count-a.count);
  return {date,total:row?.marks[total]?.length||0,list};
 });
 return owner()===who&&today()===date?result:null;
}
function message(result,lesson){
 const errou=String(lesson||'').trim().replace(/[.!?]+$/,'');
 return ['Fechei o dia.',errou&&`O NEXA errou em: ${errou}.`,result.list.length?`Mais corrigidos: ${result.list.map(x=>`${x.label} ${x.count}`).join(', ')}.`:'Nenhum campo precisou de correção.'].filter(Boolean).join(' ');
}
window.nexaFecharDia=Object.freeze({checkpoint,edited,summary,message});
})();
