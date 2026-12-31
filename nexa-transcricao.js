/* NEXA · guarda a transcrição completa ao lado do prontuário, para o NEXA Core. Só nas contas que o banco autoriza.
 * O texto fica apenas na memória até a consulta existir no servidor; nunca vai para o disco deste computador, para o prontuário nem para o log. */
(()=>{
'use strict'
let dono=null,ligada=false,conferida=false,enviando=false,avisado=false
const fila=new Map(),conta=()=>String(window.currentProf?.id||'')
/* window.sb é trocado pelos módulos da auditoria por uma conexão sem o login do médico (401): usar sempre a conexão clínica. */
const banco=()=>window.nexaClinicalSupabase18101||null
const ativa=()=>ligada&&!!dono&&dono===conta()
/* Quem marca o consentimento precisa ver que a transcrição será guardada. A tela remonta o rótulo: por isso a linha é conferida de novo a cada uso. */
const caixa=()=>document.getElementById('consent'),rotulo=()=>caixa()?.closest('label')
function aviso(){
 const alvo=rotulo()?.querySelector('span'),linha=rotulo()?.querySelector('[data-nexa-transcricao]')
 if(!ativa()){linha?.remove();return}
 if(linha||!alvo)return
 const nova=document.createElement('small');nova.dataset.nexaTranscricao='';nova.textContent='Inclui a guarda da transcrição completa por 180 dias, para melhorar o NEXA.';alvo.append(nova)
}
/* Só vale para o atendimento em que a caixa foi marcada com essa linha à vista. */
const visivel=()=>{const l=rotulo()?.querySelector('[data-nexa-transcricao]');return !!l&&l.getClientRects().length>0}
document.addEventListener('change',e=>{if(e.target===caixa())avisado=caixa().checked&&ativa()&&visivel()},true)
const permitida=()=>ativa()&&avisado&&caixa()?.checked===true
async function trocarConta(){
 const id=conta();if(id===dono&&(conferida||!id)){aviso();return}
 if(id!==dono){dono=id;ligada=conferida=avisado=false;fila.clear();aviso()}
 if(!id)return
 try{const r=await banco().rpc('nexa_transcricao_ativa',{p_owner:id});if(dono===id&&!r.error){conferida=true;ligada=r.data===true}}catch{}
 aviso()
}
/* Tira o texto da resposta: nada mais no aplicativo passa a depender dele. */
function receber(payload,consulta){
 const texto=payload?.transcript;if(typeof texto!=='string'||!permitida())return
 delete payload.transcript
 if(!texto.trim()||!consulta)return
 fila.set(consulta,{dono,texto,origem:payload.transcript_source||'server_transcription'});void enviar()
}
async function enviar(){
 if(enviando||!ativa()||navigator.onLine===false)return
 enviando=true
 try{for(const [consulta,x] of [...fila]){
  if(x.dono!==conta())break
  const r=await banco().rpc('nexa_transcricao_guardar',{p_owner:x.dono,p_consulta:consulta,p_texto:x.texto,p_origem:x.origem})
  if(!r.error&&r.data?.ok===true&&fila.get(consulta)===x)fila.delete(consulta)
 }}catch{}finally{enviando=false}
}
window.addEventListener('nexa:commercial-account',()=>void trocarConta())
window.addEventListener('nexa:encounter-started',()=>void trocarConta())
window.addEventListener('nexa:encounter-synced',()=>void enviar())
window.addEventListener('online',()=>void enviar())
window.nexaTranscricao=Object.freeze({ativa,permitida,receber,pendentes:()=>fila.size})
new MutationObserver(()=>{if(ativa()&&caixa()&&!rotulo()?.querySelector('[data-nexa-transcricao]'))aviso()}).observe(document.body,{childList:true,subtree:true})
void trocarConta()
})()
