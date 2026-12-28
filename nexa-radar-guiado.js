/* NEXA Radar guiado — tela e ligação ao NEXA. Lógica em nexa-radar-guiado-core.js; conteúdo clínico em nexa-radar-roteiros.js.
 * - Consultivo: respostas, avisos e conduta proposta nunca vão para o prontuário. A única escrita é a dos sinais vitais que o médico DIGITA ou aceita com Tab nas caixas, que são a entrada do campo "Sinais vitais registrados".
 * - Escuta a mesma transcrição ao vivo do Radar (nexaRadarTransport); não faz rede nem chamada paga.
 * - Estado e registro (perfil, vitais, respostas, correções) moram no snapshot do nexaRadar: mesma consulta, mesmo dono, mesma recuperação. Cada mudança emite `nexa:radar-guided` para a captura Data/Audit.
 * - Reserva: o Radar 3.3 continua carregado e assume por escolha do médico (lembrada por conta) ou sozinho, se este módulo falhar.
 * - MOSTRAR_CONDUTA=false tira a "Conduta proposta" da tela. */
(function(root){
'use strict'
const doc=root.document,P=root.NexaRadarGuiadoCore
if(!doc||!P||root.nexaRadarGuiado)return
const MOSTRAR_CONDUTA=true,PREF='nexa_radar_guiado:v1:'
const $=id=>doc.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
let E=P.novoEstado(),REG=[],dono='',vistas=new Map(),campoAnterior='',falhou=false,trocarPerfil=false,busca='',cache={},salvarT=0,gravou=false,condAberta=false
const uid=()=>dono||String(root.currentProf?.id||'')
function preferido(){let v=null;try{v=uid()&&root.localStorage.getItem(PREF+uid())}catch{}return v?v!=='anterior':root.NEXA_RADAR_GUIADO_PADRAO!==false}
const ativo=()=>!falhou&&preferido()
const ligado=()=>root.nexaRadarGate?root.nexaRadarGate.isOn():true
const gravando=()=>{try{return !!root.nexaRadarTransport?.recording?.()}catch{return false}}
function tentar(f){try{return f()}catch(e){falhou=true;console.warn('radar guiado: usando o Radar anterior',e);try{pintar()}catch{}return undefined}}

// ───── estado, registro e recuperação ─────
function mudou(origem){
  const antes=REG.length;P.registrar(E,REG,new Date().toISOString(),origem)
  if(REG.length>antes){
    root.dispatchEvent(new CustomEvent('nexa:radar-guided',{detail:{formato:P.FORMATO,roteiros:P.VERSAO,registro:REG.slice()}}))
    if(gravou||gravando()){clearTimeout(salvarT);salvarT=setTimeout(()=>{try{root.nexaRadar?.persist?.()}catch{}},900)}
  }
}
const linhasAgora=()=>{let t='';try{t=root.nexaRadarTransport?.transcript?.()||''}catch{}return t.split('\n').filter(l=>l.trim())}
function marcarVistas(){vistas=new Map();for(const l of linhasAgora())vistas.set(l,(vistas.get(l)||0)+1)}
function limpar(user){clearTimeout(salvarT);E=P.novoEstado();REG=[];dono=String(user??dono??'');campoAnterior='';trocarPerfil=false;busca='';cache={};gravou=false;condAberta=false;marcarVistas()}
function reset(user){limpar(user);perfilMudou();setTimeout(()=>tentar(pintar),0)}
function restore(salvo,user){const r=P.retomar(salvo);limpar(user);if(r){E=r.estado;REG=r.registro;campoAnterior=P.textoVitais(E.vitais);gravou=true}perfilMudou();setTimeout(()=>tentar(pintar),0)}
const snapshot=()=>REG.length?P.guardar(E,REG):null
function ouvirNovas(){
  if(!ligado())return
  if(gravando())gravou=true
  const conta=new Map();let novas=0
  for(const l of linhasAgora()){const n=(conta.get(l)||0)+1;conta.set(l,n);if(n>(vistas.get(l)||0)){for(const f of P.frases(l))P.ouvir(E,f);novas++}}
  if(novas){for(const [l,n] of conta)if(n>(vistas.get(l)||0))vistas.set(l,n);mudou('speech_recognized');pintar()}
  else if(!conta.size&&vistas.size)vistas=new Map()
}

// ───── sinais vitais digitados → campo do prontuário ─────
function levarVitais(){
  const ta=$('nexaVitalSigns');if(!ta)return
  const novo=P.textoVitais(E.vitais),v=ta.value,i=campoAnterior?v.toLowerCase().indexOf(campoAnterior.toLowerCase()):-1
  let r=v
  if(i>=0)r=v.slice(0,i)+novo+v.slice(i+campoAnterior.length)
  else if(novo)r=v.trim()?v.replace(/\s+$/,'')+'\n'+novo:novo
  campoAnterior=novo;r=r.replace(/^\n+|\n+$/g,'')
  if(r!==v){ta.value=r;for(const t of ['input','change'])ta.dispatchEvent(new Event(t,{bubbles:true}))}
}
const VARIANTE=()=>{const {sexo,faixa}=E.perfil;return !sexo?0:faixa==='lactente'?(sexo==='M'?2:3):sexo==='M'?0:1}
const perfilMudou=()=>root.dispatchEvent(new CustomEvent('nexa:radar-perfil',{detail:{variante:VARIANTE()}}))

// ───── tela ─────
const CSS=`
#nexaRG{display:grid;gap:14px;margin-top:12px;color:var(--ce-ink,#132f37)}#nexaRG[hidden]{display:none}
#nexaRG .g-box{background:var(--ce-panel,#fff);border:1px solid var(--ce-line,#dce6e6);border-radius:16px;padding:14px 16px;min-width:0}
#nexaRG h3{margin:0 0 9px!important;font-size:14px!important;font-weight:650!important;color:var(--ce-ink,#132f37)!important;letter-spacing:0!important;text-transform:none!important}
#nexaRG .g-row{display:flex;flex-wrap:wrap;gap:7px;align-items:center}#nexaRG .g-row+.g-row{margin-top:8px}
body #mainApp #nexaR3 #nexaRG button{font:inherit!important;font-size:14px!important;min-height:38px!important;width:auto!important;margin:0!important;padding:6px 13px!important;border-radius:10px!important;border:1px solid var(--ce-line,#dce6e6)!important;background:var(--ce-panel,#fff)!important;color:var(--ce-teal,#016c62)!important;font-weight:550!important;cursor:pointer!important;box-shadow:none!important;text-transform:none!important;letter-spacing:0!important}
body #mainApp #nexaR3 #nexaRG button:hover{background:var(--ce-tint,#def3ed)!important}#nexaRG button:focus-visible,#nexaRG input:focus-visible,#nexaRG summary:focus-visible{outline:2px solid var(--ce-teal,#016c62);outline-offset:2px}
body #mainApp #nexaR3 #nexaRG button[aria-pressed=true]{background:var(--ce-teal,#016c62)!important;border-color:var(--ce-teal,#016c62)!important;color:var(--ce-panel,#fff)!important}
body #mainApp #nexaR3 #nexaRG button.g-q{border-color:transparent!important;background:transparent!important;color:var(--ce-sub,#526a72)!important;padding:6px 9px!important}
body #mainApp #nexaR3 #nexaRG button.g-sug{border-style:dashed!important}
#nexaRG .g-n{font-size:13px;color:var(--ce-sub,#526a72);line-height:1.45}
#nexaRG input{font:inherit;font-size:16px;min-width:0;width:100%;height:42px;min-height:0;margin:0;padding:6px 10px;border-radius:10px;border:1px solid var(--ce-line,#dce6e6);background:var(--ce-bg,#f4f7f7);color:var(--ce-ink,#132f37);box-shadow:none}
#nexaRG .g-vit{display:grid;grid-template-columns:repeat(6,1fr);gap:9px}#nexaRG .g-vit label{display:block;min-width:0;margin:0;font-size:12.5px;font-weight:600;color:var(--ce-sub,#526a72)}#nexaRG .g-vit input{text-align:center;margin-top:3px}#nexaRG .g-vit small{display:block;min-height:17px;text-align:center;font-size:12px;font-weight:500}
#nexaRG{--g-red:#a8201a;--g-redbg:#fdeceb;--g-amb:#7a5200;--g-ambbg:#fff5df}html:is([data-theme=dark],[data-nexa-theme=dark]) #nexaRG{--g-red:#ffa8a1;--g-redbg:#402321;--g-amb:#ffd68a;--g-ambbg:#3a2f17}
#nexaRG .g-vit [data-c=alto] input,#nexaRG .g-vit [data-c=baixo] input{border-color:var(--g-red);background:var(--g-redbg);color:var(--g-red);font-weight:700}#nexaRG .g-vit [data-c=alto] small,#nexaRG .g-vit [data-c=baixo] small{color:var(--g-red)}
#nexaRG .g-vit [data-c=limitrofe] input,#nexaRG .g-vit [data-c=erro] input{border-color:var(--g-amb);background:var(--g-ambbg);color:var(--g-amb);font-weight:700}#nexaRG .g-vit [data-c=limitrofe] small,#nexaRG .g-vit [data-c=erro] small{color:var(--g-amb)}
#nexaRG .g-al{background:var(--g-redbg);border-color:var(--g-red);color:var(--g-red);font-weight:600;font-size:14.5px}#nexaRG .g-co{background:var(--g-ambbg);border-color:var(--g-amb);color:var(--g-amb);font-weight:600;font-size:14.5px}#nexaRG .g-co div+div{margin-top:5px}
#nexaRG .g-ess{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}#nexaRG .g-ess>div{padding:11px 13px;border:1px solid var(--ce-line,#dce6e6);border-radius:13px;background:var(--ce-panel,#fff);min-width:0}#nexaRG .g-ess>div[data-ok="1"]{background:var(--ce-tint,#def3ed)}#nexaRG .g-ess b{display:block;font-size:14px;overflow-wrap:anywhere;margin:3px 0}#nexaRG .g-ess input{height:38px;flex:1 1 70px;width:70px}
#nexaRG .g-foco{background:linear-gradient(120deg,var(--ce-panel,#fff) 32%,var(--ce-tint,#def3ed))}
#nexaRG .g-card{padding:13px 0}#nexaRG .g-card+.g-card{border-top:1px solid var(--ce-line,#dce6e6)}#nexaRG h3+.g-card{padding-top:2px}
#nexaRG .g-p{font-size:18px;font-weight:630;letter-spacing:-.02em;line-height:1.3;margin-bottom:10px}#nexaRG .g-tag{display:inline-block;font-size:11.5px;font-weight:650;letter-spacing:0;border-radius:6px;padding:2px 7px;margin-left:8px;vertical-align:middle;background:var(--g-ambbg);color:var(--g-amb)}#nexaRG .g-tag.al{background:var(--g-redbg);color:var(--g-red)}#nexaRG .g-card input{width:120px;height:38px}
#nexaRG .g-ans{display:flex;gap:10px;justify-content:space-between;align-items:center;padding:7px 0;border-top:1px solid var(--ce-line,#dce6e6);font-size:14px}#nexaRG .g-ans:first-of-type{border-top:0}#nexaRG .g-ans button{flex:none}#nexaRG .g-ans>div{min-width:0;overflow-wrap:anywhere}
#nexaRG .g-m,#nexaRG .g-l{display:contents}@media(min-width:1180px){#nexaRG{grid-template-columns:minmax(0,1fr) 372px;align-items:start}#nexaRG .g-m,#nexaRG .g-l{display:grid;gap:14px;min-width:0}#nexaRG .g-l{grid-column:2;grid-row:1}#nexaRG .g-l .g-vit{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:1179px){#rgPerfil{order:1}#rgVitais{order:2}#rgAlarmes{order:3}#rgAvisos{order:4}#rgEss{order:5}#rgHip{order:6}#rgFoco{order:7}#rgResp{order:8}#rgAntes{order:9}#rgLembrar{order:10}#rgCond{order:11}}
#nexaRG summary{cursor:pointer;color:var(--ce-ink,#132f37)!important;font-size:14px!important;font-weight:650;min-height:28px}#nexaRG details p{margin:8px 0 0;font-size:14px;line-height:1.5}#nexaRG details a{color:var(--ce-teal,#016c62)}
#nexaRGTroca{margin-top:10px;font-size:13px;color:var(--ce-sub,#526a72)}body #mainApp #nexaR3 #nexaRGTroca button{font:inherit!important;font-size:13px!important;width:auto!important;min-height:38px!important;margin:0!important;padding:4px 8px!important;border:0!important;background:transparent!important;color:var(--ce-teal,#016c62)!important;font-weight:600!important;text-decoration:underline;cursor:pointer;box-shadow:none!important}
body[data-rg=on] #nexaR3 :is(#r3Ess,#r3EssEdit,.r3-main,.r3-sec2,.r3-cov,.r3-ind,#r3Close,#r3Clar,#r3Pend,#r3Exam,#r3Next,#r3Msg){display:none!important}
@media(max-width:760px){#nexaRG .g-vit{grid-template-columns:repeat(3,minmax(0,1fr))}#nexaRG .g-ess{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#nexaRG .g-box{padding:13px}body #mainApp #nexaR3 #nexaRG button{min-height:42px!important}#nexaRG .g-ess input,#nexaRG .g-card input{height:42px}}
`
const bt=(a,v,t,on,cls='',extra='')=>`<button type="button" class="${cls}" data-g="${a}" data-v="${esc(v)}"${on===undefined?'':` aria-pressed="${!!on}"`}${extra}>${esc(t)}</button>`
const hip=(p,on,cls='')=>bt('hip',p.id,p.titulo+(on&&p.cid?' · '+p.cid:''),on,cls,on?' title="Tirar esta hipótese"':'')
function perfilHtml(){
  const p=E.perfil,completo=p.sexo&&p.faixa&&!P.precisaIdade(p)&&(!P.podeGestar(p)||p.gestante)
  const co2=p.co2||P.podeReterCO2(E)?`<div class="g-row"><span class="g-n">DPOC que retém CO₂? Muda a faixa da saturação.</span>${bt('co2','sim','Sim',p.co2==='sim')}${bt('co2','nao','Não',p.co2==='nao')}</div>`:''
  if(completo&&!trocarPerfil){const l=[P.SEXOS.find(x=>x[0]===p.sexo)[1],P.FAIXAS.find(x=>x[0]===p.faixa)[1],P.idadeDe(p)?.[1],p.gestante==='sim'?'Gestante':''].filter(Boolean).join(' · ');return `<div class="g-row"><b>${esc(l)}</b>${bt('trocar','1','Trocar',undefined,'g-q')}</div>${co2}`}
  return `<h3>Paciente</h3><div class="g-row">${P.SEXOS.map(([k,l])=>bt('sexo',k,l,p.sexo===k)).join('')}</div><div class="g-row">${P.FAIXAS.map(([k,l])=>bt('faixa',k,l,p.faixa===k)).join('')}</div>
  ${P.IDADES[p.faixa]?`<div class="g-row">${P.IDADES[p.faixa].map(x=>bt('idade',x[0],x[1],p.idade===x[0])).join('')}</div>`:''}
  ${P.podeGestar(p)?`<div class="g-row"><span class="g-n">Gestante?</span>${bt('gest','sim','Sim',p.gestante==='sim')}${bt('gest','nao','Não',p.gestante==='nao')}</div>`:''}${co2}`
}
// Caixas da tela: a PA tem duas (sistólica e diastólica), guardadas juntas como 120x80.
const CAIXAS=[['pas','PAS','120','mmHg'],['pad','PAD','80','mmHg'],...P.VITAIS.filter(v=>v[0]!=='pa')]
const partePA=k=>{const [a='',b='']=String(E.vitais.pa||'').split(/\s*[x\/]\s*/i);return k==='pas'?a:b}
const valorCaixa=k=>k==='pas'||k==='pad'?partePA(k):E.vitais[k]||''
const chave=k=>k==='pas'||k==='pad'?'pa':k
// O valor aparente só pode ser aceito com Tab quando é normal para o paciente marcado (nunca para lactente ou criança sem conferir a faixa).
function sugestao(k){
  const v=P.VITAIS.find(x=>x[0]===chave(k))[2],p=E.perfil
  if(p.faixa&&P.classificar(chave(k),P.lerVital(chave(k),v),p)!=='normal')return ''
  return CAIXAS.find(x=>x[0]===k)[2]
}
function guardaCaixa(k,v){
  if(k!=='pas'&&k!=='pad'){E.vitais[k]=v;return}
  const junto=k==='pas'&&v.match(/^\s*(\d{1,3})\s*[x\/]\s*(\d{1,3})\s*$/i)   // quem digita 120x80 na primeira caixa preenche as duas
  const a=junto?junto[1]:k==='pas'?v.trim():partePA('pas'),b=junto?junto[2]:k==='pad'?v.trim():partePA('pad')
  E.vitais.pa=a||b?a+'x'+b:''
}
const vitaisHtml=()=>`<h3>Sinais vitais</h3><div class="g-vit">${CAIXAS.map(([k,l,,u])=>`<label data-k="${k}">${l}<input data-gv="${k}" inputmode="decimal" autocomplete="off" maxlength="8" aria-label="${l} em ${u}" value="${esc(valorCaixa(k))}"><small></small></label>`).join('')}</div><div class="g-n">Tab aceita o valor que aparece em cinza. Vazio conta como não aferido.</div>`
function pintarVitais(){for(const l of $('nexaRG').querySelectorAll('[data-k]')){const k=l.dataset.k,c0=chave(k),v=P.lerVital(c0,E.vitais[c0]),c=P.classificar(c0,v,E.perfil),i=l.querySelector('input'),t=valorCaixa(k),falta=c0==='pa'&&E.vitais.pa&&!(partePA('pas')&&partePA('pad'))
  if(doc.activeElement!==i&&i.value!==t)i.value=t
  const ph=sugestao(k)||'—';if(i.placeholder!==ph)i.placeholder=ph
  const msg=falta?(t?'':'falta'):v?.erro?(k==='pad'?'':c0==='pa'?'confira a PA':v.erro):k==='pad'?'':c==='limitrofe'?'limítrofe':c==='alto'||c==='baixo'?c:v&&!c?(!E.perfil.faixa?'marque a idade':P.precisaIdade(E.perfil)?'escolha a idade':''):''
  l.dataset.c=falta?(t?'':'erro'):v?.erro?'erro':c;l.querySelector('small').textContent=msg}}
function essHtml(){return P.ESSENCIAIS.map(q=>{const r=E.respostas[q.id];return `<div data-ess="${q.id}" data-ok="${r&&!r.confirmar?1:0}"><span class="g-n">${esc(q.curta)}${q.opcional?' (opcional)':''}</span>${r?`<b>${esc(r.v==='Não'?'Nega':r.v)}${r.extra?' · '+esc(r.extra):''}</b><div class="g-row">${r.confirmar?bt('confirmar',q.id,'Confirmar'):''}${bt('desfazer',q.id,'Desfazer',undefined,'g-q')}</div>`:`<div class="g-row" style="margin-top:6px">${bt('r',q.id+'|Não','Nega')}<input data-x="${q.id}" maxlength="120" placeholder="Qual?" aria-label="${esc(q.curta)}: qual"></div>`}</div>`}).join('')}
function cartao(q){
  const campo=(ph,modo='text')=>`<input data-x="${q.id}" maxlength="120" inputmode="${modo}" placeholder="${esc(ph)}" aria-label="${esc(q.curta)}: ${esc(ph)}">`
  let c
  if(q.tipo==='sn')c=bt('r',q.id+'|Sim','Sim')+bt('r',q.id+'|Não','Não')+(q.num?campo(q.num.rotulo,'decimal'):'')
  else if(q.tipo==='escolha')c=q.ops.map(o=>bt('r',q.id+'|'+o[0],o[0])).join('')+(q.dor?campo('0 a 10','numeric')+bt('valor',q.id,'OK'):'')
  else c=campo(q.tipo==='num'?'número':q.tipo==='tempo'?'ex.: 2 dias':'escreva',q.tipo==='num'?'numeric':'text')+bt('valor',q.id,'OK')
  return `<div class="g-card" data-q="${q.id}"><div class="g-p">${esc(q.texto)}${q.alarme?'<span class="g-tag al">alarme</span>':q.risco?'<span class="g-tag">risco</span>':''}</div><div class="g-row">${c}${bt('r',q.id+'|Não se aplica','Não se aplica',undefined,'g-q')}${bt('pular',q.id,'Pular',undefined,'g-q')}</div></div>`
}
function hipHtml(){return `<h3>Hipótese</h3><div class="g-row">${E.hipoteses.map(h=>hip(P.PROTOCOLOS[h],true)).join('')||'<span class="g-n">Aparece sozinha quando a queixa for dita. Se preferir, busque abaixo.</span>'}</div>
  ${E.sugeridas.length?`<div class="g-row"><span class="g-n">Considerar também:</span>${E.sugeridas.slice(0,4).map(h=>hip(P.PROTOCOLOS[h],false,'g-sug')).join('')}</div>`:''}<div class="g-row"><input id="rgBusca" maxlength="60" autocomplete="off" placeholder="Incluir outra queixa" aria-label="Incluir outra queixa" value="${esc(busca)}"></div><div class="g-row" id="rgAchados"></div>`}
function achados(){const el=$('rgAchados');if(!el)return;const t=P.norm(busca);el.innerHTML=t.length<2?'':Object.values(P.PROTOCOLOS).filter(p=>!E.hipoteses.includes(p.id)&&P.cabe(p.so,E.perfil)&&(P.norm(p.titulo+' '+p.nome+' '+p.pensar).includes(t)||p.gatilho.test(t))).slice(0,6).map(p=>hip(p,false)).join('')||'<span class="g-n">Nada encontrado.</span>'}
function focoHtml(){
  const f=P.emFoco(E),resto=P.abertas(E).length-f.length
  return `<h3>Perguntar agora</h3>${f.map(cartao).join('')||`<div class="g-n">${E.hipoteses.length?'Nenhuma pergunta aberta para esta queixa.':'As perguntas aparecem conforme a conversa.'}</div>`}${resto>0||E.puladas.length?`<div class="g-row g-n">${resto>0?`Mais ${resto} na fila.`:''}${E.puladas.length?bt('voltar','1','Ver puladas ('+E.puladas.length+')',undefined,'g-q'):''}</div>`:''}`
}
function respHtml(){
  const ord=P.perguntasDe(E.hipoteses).map(q=>q.id),l=Object.keys(E.respostas).filter(id=>P.BANCO[id]).sort((a,b)=>ord.indexOf(a)-ord.indexOf(b))
  return l.length?`<h3>Já respondido</h3>${l.map(id=>{const r=E.respostas[id];return `<div class="g-ans" data-a="${id}"><div><b>${esc(P.BANCO[id].curta)}: ${esc(r.v)}${r.extra?' · '+esc(r.extra):''}</b><div class="g-n">${r.origem==='clique'?'marcado por você':(r.conflito?'<b class="g-tag" style="margin:0 6px 0 0">confirmar</b>Ouvi sim e não. ':'')+(!r.frase?'ouvido na conversa':'ouvido: “'+esc(String(r.frase||'').slice(0,160))+'”')}</div>${r.conflito?`<div class="g-row">${bt('r',id+'|Sim','Sim')}${bt('r',id+'|Não','Não')}</div>`:''}</div>${bt('desfazer',id,'Desfazer',undefined,'g-q')}</div>`}).join('')}`:''
}
function antesHtml(){
  if(!E.hipoteses.length&&!Object.keys(E.respostas).length)return ''
  const a=P.antesDeLiberar(E),l=[];if(a.essenciais.length)l.push('Sempre perguntar: <b>'+esc(a.essenciais.join(' · '))+'</b>');if(a.alarmes.length)l.push('Alarmes sem resposta: <b>'+esc(a.alarmes.join(' · '))+'</b>');if(a.riscos.length)l.push('Riscos sem resposta: '+esc(a.riscos.join(' · ')));if(a.outras)l.push('Outras perguntas abertas: '+a.outras)
  const cf=Object.keys(E.respostas).filter(id=>E.respostas[id].confirmar);if(cf.length)l.unshift('Confirmar: <b>'+esc(cf.map(id=>(P.BANCO[id]||P.ESSENCIAIS.find(q=>q.id===id))?.curta).join(' · '))+'</b>')
  l.push(a.vitais.length?'Não aferidos: '+esc(a.vitais.join(', ')):'Vitais completos.')
  return `<h3>Antes de liberar</h3><div class="g-n">${l.join('<br>')}</div>`
}
const lembrarHtml=()=>E.hipoteses.length?`<h3>Para lembrar</h3><div class="g-n">${E.hipoteses.map(h=>P.PROTOCOLOS[h]).map(p=>`<b>${esc(p.titulo)}.</b> No exame: ${esc(p.exame)}. Pensar também em: ${esc(p.pensar)}.`).join('<br>')}</div>`:''
const condutaHtml=()=>MOSTRAR_CONDUTA&&E.hipoteses.length?`<details id="rgConduta"${condAberta?' open':''}><summary>Conduta proposta</summary>${P.textoConduta(E).map(c=>`<p><b>${esc(c.titulo)}.</b> ${esc(c.texto)}</p><p class="g-n">Fontes: ${c.fontes.map(f=>`<a href="${esc(f[1])}" target="_blank" rel="noopener noreferrer">${esc(f[0])}</a>`).join('; ')}</p>`).join('')}<p class="g-n">Apoio à decisão, quem decide é o médico. Não vai para o prontuário.</p></details>`:''
function montar(){
  const h=$('nexaR3');if(!h)return null
  if(!$('nexaRGStyle')){const s=doc.createElement('style');s.id='nexaRGStyle';s.textContent=CSS;doc.head.append(s)}
  let g=$('nexaRG')
  if(!g){
    g=doc.createElement('section');g.id='nexaRG';g.setAttribute('aria-label','Radar guiado')
    g.innerHTML='<div class="g-l"><div class="g-box" id="rgPerfil"></div><div class="g-box" id="rgVitais"></div><div class="g-box" id="rgAntes"></div><div class="g-box" id="rgLembrar"></div><div class="g-box" id="rgCond"></div></div><div class="g-m"><div class="g-box g-al" id="rgAlarmes" role="status"></div><div class="g-box g-co" id="rgAvisos" role="status"></div><div class="g-ess" id="rgEss"></div><div class="g-box" id="rgHip"></div><div class="g-box g-foco" id="rgFoco"></div><div class="g-box" id="rgResp"></div></div>'
    ;($('r3Alerts')||h.firstElementChild).after(g);const t=doc.createElement('div');t.id='nexaRGTroca';h.append(t)
    g.addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(b)tentar(()=>clicar(b))})
    g.addEventListener('toggle',e=>{if(e.target.id==='rgConduta')condAberta=e.target.open},true)
    g.addEventListener('input',e=>tentar(()=>{const k=e.target.dataset?.gv;if(k){guardaCaixa(k,e.target.value);derivados()}else if(e.target.id==='rgBusca'){busca=e.target.value;achados()}}))
    g.addEventListener('change',e=>tentar(()=>{if(e.target.dataset?.gv){levarVitais();mudou('physician_manual')}else if(e.target.dataset?.x&&P.ESSENCIAIS.some(q=>q.id===e.target.dataset.x))valor(e.target.dataset.x,true)}))
    g.addEventListener('keydown',e=>{   // Tab numa caixa vazia aceita o valor aparente: ato do médico, como digitar
      const k=e.target.dataset?.gv;if(e.key!=='Tab'||e.shiftKey||e.ctrlKey||e.altKey||e.metaKey||!k||e.target.value.trim())return
      const v=sugestao(k);if(!v)return
      e.target.value=v;tentar(()=>{guardaCaixa(k,v);derivados();levarVitais();mudou('physician_manual')})
    })
    g.addEventListener('keydown',e=>{if(e.key!=='Enter'||!e.target.matches?.('input'))return;e.preventDefault();if(e.target.dataset.x&&P.BANCO[e.target.dataset.x])tentar(()=>valor(e.target.dataset.x));else e.target.blur()})
    t.addEventListener('click',e=>{const b=e.target.closest('[data-rgt]');if(!b)return;falhou=false;try{if(uid())root.localStorage.setItem(PREF+uid(),b.dataset.rgt)}catch{}cache={};tentar(pintar)})
  }
  return g
}
function poe(id,html,digitando){const el=$(id);if(!el)return;if(digitando&&el.contains(doc.activeElement)&&doc.activeElement.matches('input')&&doc.activeElement.value.trim())return
  if(cache[id]!==html){cache[id]=html;el.innerHTML=html}el.hidden=!html;el.style.display=html?'':'none'}
function derivados(){
  pintarVitais();const al=P.alarmes(E),co=P.combinados(E)
  poe('rgAlarmes',al.length?'Atenção: '+esc(al.join(' · ')):'');poe('rgAvisos',co.map(x=>`<div>${esc(x)}</div>`).join(''));poe('rgAntes',antesHtml())
}
function pintar(){
  const g=montar();if(!g)return
  const on=ativo()&&ligado();if(on)doc.body.dataset.rg='on';else delete doc.body.dataset.rg
  g.hidden=!on
  const t=ligado()?(ativo()?'<button type="button" data-rgt="anterior">Usar o Radar anterior</button>':`${falhou?'O Radar novo parou e o anterior assumiu. ':''}<button type="button" data-rgt="guiado">Usar o Radar novo</button>`):'';const tr=$('nexaRGTroca');if(tr.innerHTML!==t)tr.innerHTML=t
  if(!on)return
  poe('rgPerfil',perfilHtml());if(!cache.rgVitais)poe('rgVitais',vitaisHtml())
  poe('rgEss',essHtml(),true);poe('rgHip',hipHtml(),true);achados();poe('rgFoco',focoHtml(),true);poe('rgResp',respHtml());poe('rgLembrar',lembrarHtml());poe('rgCond',condutaHtml());derivados()
}
function texto(id){return $('nexaRG').querySelector(`[data-x="${id}"]`)?.value.trim()||''}
function valor(id,depois){
  const t=texto(id),q=P.BANCO[id];if(!t)return;if(q?.dor&&!(Number.isInteger(Number(t))&&Number(t)>=0&&Number(t)<=10))return
  P.gravar(E,id,q?{v:q.dor?t+'/10':t,origem:'clique'}:{v:/^(n[aã]o|nega|nenhum\w*)$/i.test(t)?'Não':'Sim',extra:/^(n[aã]o|nega|nenhum\w*)$/i.test(t)?undefined:t,origem:'clique'})
  if(depois){P.cruzar(E);mudou('physician_manual');setTimeout(()=>tentar(pintar),250)}else fim()   // repinta depois: não engole o toque que tirou o foco do campo
}
function fim(){doc.activeElement?.matches?.('#nexaRG input:not([data-gv])')&&doc.activeElement.blur();P.cruzar(E);mudou('physician_manual');pintar()}
function clicar(b){
  const a=b.dataset.g,v=b.dataset.v,p=E.perfil
  if(a==='trocar'){trocarPerfil=true;return pintar()}
  if(['sexo','faixa','idade','gest','co2'].includes(a)){
    if(a==='sexo')p.sexo=v;if(a==='faixa'){p.faixa=v;delete p.idade}if(a==='idade')p.idade=v;if(a==='gest')p.gestante=v;if(a==='co2')p.co2=v
    if(a!=='co2')P.ajustarPerfil(E);if(a==='idade'||a==='gest'||(a==='faixa'&&!P.precisaIdade(p)&&!P.podeGestar(p)))trocarPerfil=false
    perfilMudou();return fim()
  }
  if(a==='r'){const i=v.indexOf('|'),id=v.slice(0,i),x=v.slice(i+1),t=x==='Não se aplica'||x==='Não'?'':texto(id),q=P.BANCO[id];P.gravar(E,id,{v:x,extra:t?t+(q?.num?' '+q.num.rotulo:q?.dor?'/10':''):undefined,origem:'clique'});return fim()}
  if(a==='valor')return valor(v)
  if(a==='confirmar')P.gravar(E,v,{...E.respostas[v],confirmar:false,origem:'clique'})
  if(a==='pular')E.puladas.push(v);if(a==='voltar')E.puladas=[];if(a==='desfazer')P.desfazer(E,v)
  if(a==='hip'){P.alternarHipotese(E,v);busca=''}
  fim()
}
root.nexaRadarGuiado=Object.freeze({snapshot,restore,reset,variante:()=>ativo()&&ligado()?VARIANTE():0,ativo,estado:()=>JSON.parse(JSON.stringify(E)),registro:()=>JSON.parse(JSON.stringify(REG)),versao:P.VERSAO})
function iniciar(){tentar(pintar);for(const n of ['nexa:radar-enabled','nexa:consultation-reset','nexa:continuous-soap-mounted'])root.addEventListener(n,()=>setTimeout(()=>tentar(pintar),0));setInterval(()=>{if(!falhou)tentar(()=>{if(!$('nexaRG')||!dono&&root.currentProf?.id)pintar();ouvirNovas()})},500)}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',iniciar,{once:true});else iniciar()
})(globalThis)
