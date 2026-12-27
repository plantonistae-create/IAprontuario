/* NEXA · atualização: ao voltar para o app (ou a cada 30 min aberto), confere se saiu versão nova e recarrega sozinho.
 * Só recarrega quando window.nexaPodeRecarregar() diz que não há atendimento, gravação ou digitação em andamento.
 * Também recarrega uma vez se o visual atual não montou. Cada versão é tentada uma única vez por aba, para nunca ficar em repetição. */
(()=>{
'use strict'
const TOKEN=/nexa-hotfix\.js\?v=([\w.-]+)/,FEITO='nexa.atualizou.v1',MIN=10*60000
const minha=TOKEN.exec(document.querySelector('script[src*="nexa-hotfix.js"]')?.src||'')?.[1]||''
let ultima=0,nova='',indo=false
const feito=()=>{try{return sessionStorage.getItem(FEITO)||''}catch{return 'sem-memoria'}}   /* sem como lembrar, não recarrega */
const livre=()=>{try{return window.nexaPodeRecarregar?.()===true}catch{return false}}
const semVisual=()=>{const b=document.body;return !!window.nexaModulesReady&&!document.documentElement.classList.contains('nx-boot')&&b.classList.contains('nexa-doctor-view')&&window.currentProf?.clinical_access===true&&!b.classList.contains('commercial41')}
async function trocar(motivo){
 const f=feito();if(indo||f==='sem-memoria'||f.split(',').includes(motivo)||!livre())return
 indo=true
 try{
  /* o service worker novo assume antes, senão a página volta pela versão antiga dele */
  const r=await navigator.serviceWorker?.getRegistration?.()
  if(r)await Promise.race([r.update().then(()=>new Promise(ok=>{const w=r.installing||r.waiting;if(!w)return ok();w.addEventListener('statechange',()=>{if(w.state==='activated')ok()})})),new Promise(ok=>setTimeout(ok,5000))])
 }catch{}
 if(!livre()){indo=false;return}
 try{sessionStorage.setItem(FEITO,[...f.split(',').filter(Boolean).slice(-5),motivo].join(','))}catch{indo=false;return}
 location.reload()
}
async function conferir(){
 if(document.hidden||!minha)return
 if(!nova&&Date.now()-ultima>MIN){
  ultima=Date.now()
  try{const r=await fetch('./sw.js?conferir='+ultima,{cache:'no-store'});if(r.ok){const t=TOKEN.exec(await r.text())?.[1];if(t&&t!==minha)nova=t}else ultima=0}catch{ultima=0}
 }
 if(nova)return trocar(nova)
}
addEventListener('pageshow',conferir)
document.addEventListener('visibilitychange',conferir)
addEventListener('online',conferir)
let n=0
setInterval(()=>{n++
 if(!document.hidden&&semVisual()&&n>1)void trocar('visual-'+minha)
 if(nova||n%60===0)void conferir()   /* versão achada durante um atendimento: entra assim que ele terminar */
},30000)
})()
