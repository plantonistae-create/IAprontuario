/* NEXA · abertura: cobre a tela com a marca até o visual atual estar pronto, para o antigo não aparecer.
 * Sai quando: casca 4.1 pronta (médico) | tela de entrada (sem sessão, ou aviso nela) | criação de senha | auditor/admin com os módulos carregados.
 * Nunca prende o usuário: depois de 15 s sai de qualquer jeito. */
(()=>{
'use strict'
if(window.NEXA_ABERTURA===false)return   /* só os testes que clicam durante a montagem da tela desligam */
const H=document.documentElement,LIMITE=15000
let semSessao=false,avisoAntigo='',desde=0,timer=0
const aviso=()=>document.getElementById('loginBanner')?.textContent.trim()||''
const visivel=id=>{const e=document.getElementById(id);return !!e&&getComputedStyle(e).display!=='none'}
function pronto(){
 const b=document.body;if(!b)return false
 if(document.getElementById('nexaPasswordSetupGate'))return true
 if(visivel('loginGate'))return semSessao||aviso()!==avisoAntigo
 if(!visivel('mainApp'))return false
 if(b.classList.contains('nexa-doctor-view')&&window.currentProf?.clinical_access!==false)return b.classList.contains('commercial41')
 return !!window.nexaModulesReady
}
function ver(){if(!pronto()&&Date.now()-desde<LIMITE)return;clearInterval(timer);timer=0;requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!timer)H.classList.remove('nx-boot')}))}
function cobrir(){desde=Date.now();H.classList.add('nx-boot');if(!timer)timer=setInterval(ver,50)}
/* entrou(): sessão válida, a tela do médico ainda vai montar; cobre de novo quem veio do login. */
window.nexaAbertura=Object.freeze({semSessao(){semSessao=true},entrou(){semSessao=false;avisoAntigo=aviso();cobrir()}})
cobrir()
})()
