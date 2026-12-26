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
function merge(base,local,remote){
 local=clone(local);remote=clone(remote);base=base&&clone(base)
 const out={},troca=new Map()
 for(const k of new Set([...Object.keys(remote),...Object.keys(local)])){
  if(LISTS.includes(k)||k==='site')continue
  const v=base?(same(local[k],base[k])?remote[k]:local[k]):(remote[k]===undefined?local[k]:remote[k])
  if(v!==undefined)out[k]=v
 }
 for(const k of LISTS){
  const by=l=>new Map((l||[]).map(x=>[x.id,x])),B=by(base?.[k]),L=by(local[k]),R=by(remote[k]),res=[]
  for(const id of new Set([...R.keys(),...L.keys()])){
   const b=B.get(id),l=L.get(id),r=R.get(id)
   if(l&&r){res.push(b&&!same(l,b)?l:r);continue}
   if(r){if(!b||!same(r,b))res.push(r);continue}
   if(b&&same(l,b))continue
   const igual=(remote[k]||[]).find(x=>nome(x)===nome(l)&&(k==='sites'||x.text===l.text))
   if(igual)troca.set(id,igual.id);else res.push(l)
  }
  out[k]=res
 }
 for(const s of out.sites)if(troca.has(s.template))s.template=troca.get(s.template)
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
