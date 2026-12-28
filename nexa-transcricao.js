/* NEXA · guarda a transcrição completa ao lado do prontuário, para o NEXA Core. Só nas contas que o banco autoriza.
 * O texto fica apenas na memória até a consulta existir no servidor; nunca vai para o disco deste computador, para o prontuário nem para o log. */
(()=>{
'use strict'
let dono=null,ligada=false,conferida=false,enviando=false,textoOriginal=null
const fila=new Map(),conta=()=>String(window.currentProf?.id||'')
const banco=()=>{try{return sb}catch{return null}}
const ativa=()=>ligada&&!!dono&&dono===conta()
/* Quem marca o consentimento precisa ver que a transcrição será guardada. */
function aviso(){
 const span=document.getElementById('consent')?.closest('label')?.querySelector('span');if(!span)return
 textoOriginal??=span.textContent
 span.textContent=ativa()?'Confirmo que o paciente foi informado da gravação, do uso de inteligência artificial para documentar esta consulta e da guarda da transcrição para melhorar o NEXA, e concordou.':textoOriginal
}
async function trocarConta(){
 const id=conta();if(id===dono&&(conferida||!id))return
 if(id!==dono){dono=id;ligada=conferida=false;fila.clear();aviso()}
 if(!id)return
 try{const r=await banco().rpc('nexa_transcricao_ativa',{p_owner:id});if(dono===id&&!r.error){conferida=true;ligada=r.data===true}}catch{}
 aviso()
}
/* Tira o texto da resposta: nada mais no aplicativo passa a depender dele. */
function receber(payload,consulta){
 const texto=payload?.transcript;if(typeof texto!=='string'||!ativa())return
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
window.nexaTranscricao=Object.freeze({ativa,receber,pendentes:()=>fila.size})
void trocarConta()
})()
