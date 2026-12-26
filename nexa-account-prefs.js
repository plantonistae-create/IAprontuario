/* NEXA · preferências na conta: junta a cópia deste navegador com a da conta e conversa com o banco (nexa_prefs_load / nexa_prefs_save).
 * merge() é puro. "base" é a última versão igual nos dois lados: mostra quem mudou o quê e o que foi removido de propósito. */
(function(root,f){const api=f();if(typeof module==='object'&&module.exports)module.exports=api;else root.NexaAccountPrefs=api})(typeof window==='undefined'?globalThis:window,()=>{
'use strict'
const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v===undefined?null:v)
const same=(a,b)=>stable(a)===stable(b)
const clone=v=>JSON.parse(JSON.stringify(v))
const LISTS=['templates','sites'],nome=x=>String(x.name||'').trim().toLowerCase()
/* O local ativo é de cada computador (o do hospital A continua no hospital A); não conta como diferença a enviar. */
const semLocal=p=>{const {site,...r}=p||{};return r}
const pending=(p,base)=>!base||!same(semLocal(p),semLocal(base))
/* Três vias, propriedade por propriedade: só o que mudou aqui em relação à base vence o que veio da conta. */
const campos=(b,l,r)=>{const o={};for(const k of new Set([...Object.keys(r),...Object.keys(l)])){const v=same(l[k],b[k])?r[k]:l[k];if(v!==undefined)o[k]=v}return o}
const lista=(b,l,r)=>[...r.filter(x=>l.includes(x)||!b.includes(x)),...l.filter(x=>!r.includes(x)&&!b.includes(x))]
const semId=({id,name,archived,caps,...x})=>({...x,caps:caps||'upper',archived:!!archived})
const livre=(res,n)=>{const usado=new Set(res.map(nome));let i=2,c=n;while(usado.has(c.trim().toLowerCase()))c=`${n} (${i++})`;return c}
function merge(base,local,remote){
 local=clone(local);remote=clone(remote);base=base&&clone(base)
 const out={},troca=new Map()
 for(const k of new Set([...Object.keys(remote),...Object.keys(local)])){
  if(LISTS.includes(k)||k==='site')continue
  const v=!base?(remote[k]===undefined?local[k]:remote[k]):k==='fav'?lista(base.fav||[],local.fav||[],remote.fav||[]):same(local[k],base[k])?remote[k]:local[k]
  if(v!==undefined)out[k]=v
 }
 for(const k of LISTS){   /* modelos antes: os locais apontam para eles */
  const by=l=>new Map((l||[]).map(x=>[x.id,x])),B=by(base?.[k]),L=by(local[k]),R=by(remote[k]),res=[],novos=[],copias=[]
  for(const id of new Set([...R.keys(),...L.keys()])){
   const b=B.get(id),l=L.get(id),r=R.get(id)
   if(l&&r){
    if(!b){res.push(r);continue}
    if(k==='templates'&&!same(l.text,b.text)&&!same(r.text,b.text)&&!same(l.text,r.text))copias.push({...r,id:crypto.randomUUID()})   /* os dois reescreveram o texto: guarda as duas versões */
    res.push(campos(b,l,r));continue
   }
   if(r){if(!b||!same(r,b))res.push(r);continue}
   if(b&&same(l,b))continue
   novos.push(l)
  }
  /* Só daqui: compara com o que realmente ficou. Igual vira um só; mesmo nome e conteúdo diferente ficam os dois, com nomes distintos. */
  for(const l of novos){
   if(k==='sites'&&troca.has(l.template))l.template=troca.get(l.template)
   const igual=res.find(x=>nome(x)===nome(l)&&same(semId(x),semId(l)))
   if(igual)troca.set(l.id,igual.id);else{l.name=livre(res,l.name);res.push(l)}
  }
  for(const c of copias){c.name=livre(res,c.name);res.push(c)}
  /* Renomeados nos dois lados para o mesmo nome */
  if(k==='sites')res.forEach((x,i)=>{x.name=livre(res.slice(0,i),x.name)})
  out[k]=res
 }
 const quer=base||local.site?local.site:remote.site,site=troca.get(quer)||quer||''
 out.site=out.sites.some(s=>s.id===site&&!s.archived)?site:''
 return out
}
/* call(nome, argumentos) -> {data,error}. valid(prefs) recusa formato estranho. get()/set() leem e trocam as preferências em uso. */
async function sync({call,valid,get,set,base,push=true,force=false}){
 for(let n=0;n<4;n++){
  const r=await call('nexa_prefs_load',{})
  if(r.error)throw Error('ACCOUNT')
  const remote=r.data||null
  if(remote&&!valid(remote.prefs))throw Error('ACCOUNT_FORMAT')
  const local=get();if(!local)return null
  const next=remote?merge(base,local,remote.prefs):clone(local)
  if(remote&&!same(next,local))set(clone(next))   /* cópia: quem usa altera o objeto; a base não pode mudar junto */
  if(remote&&!pending(next,remote.prefs)&&!(force&&next.site!==remote.prefs.site))return{rev:remote.rev,base:next,sent:false}
  if(!push&&!remote)return null
  const s=await call('nexa_prefs_save',{p_rev:remote?remote.rev:0,p_prefs:next})
  if(s.error)throw Error('ACCOUNT')
  if(s.data?.ok)return{rev:s.data.rev,base:next,sent:true}
  base=remote?clone(remote.prefs):base
 }
 throw Error('ACCOUNT_BUSY')
}
return Object.freeze({merge,pending,sync,same,clone})
})
