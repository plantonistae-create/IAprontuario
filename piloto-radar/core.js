/* NEXA Radar — PILOTO (GECA e respiratório). Lógica pura: sem rede, sem DOM, sem chamada paga, sem escrita no prontuário.
 * Faixas de sinais vitais e perguntas são PROPOSTAS, ainda não aprovadas clinicamente (ver REGRAS-PARA-APROVACAO.md). */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RadarPiloto=api})(globalThis,()=>{
'use strict'
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()

// ───── perfil ─────
const SEXOS=[['M','Homem'],['F','Mulher']]
const FAIXAS=[['lactente','Lactente'],['crianca','Criança'],['adolescente','Adolescente'],['adulto','Adulto'],['idoso','Idoso']]
function modeloExame({sexo,faixa}={}){
  if(!sexo)return ''
  if(faixa==='lactente')return sexo==='M'?'Lactente menino':'Lactente menina'
  if(faixa==='crianca')return sexo==='M'?'Criança menino':'Criança menina'
  return sexo==='M'?'Homem':'Mulher'
}
const podeGestar=p=>p?.sexo==='F'&&['adolescente','adulto'].includes(p?.faixa)

// ───── sinais vitais ─────
const VITAIS=[['pa','PA','120x80','mmHg'],['fc','FC','88','bpm'],['fr','FR','18','irpm'],['sat','Sat','97','%'],['t','T','36,8','°C']]
// Idade fina: FC e FR mudam muito nos primeiros anos. [p1,p10,p90,p99] de Fleming et al., Lancet 2011;377:1011-18, Web Tables 4 e 5.
const IDADES={
  lactente:[
    ['0-3m','< 3 meses',[107,123,164,181],[25,34,57,66]],['3-6m','3 a 5 meses',[104,120,159,175],[24,33,55,64]],
    ['6-9m','6 a 8 meses',[98,114,152,168],[23,31,52,61]],['9-12m','9 a 11 meses',[93,109,145,161],[22,30,50,58]],
    ['12-18m','12 a 17 meses',[88,103,140,156],[21,28,46,53]],['18-24m','18 a 23 meses',[82,98,135,149],[19,25,40,46]]],
  crianca:[
    ['2-3a','2 anos',[76,92,128,142],[18,22,34,38]],['3-4a','3 anos',[70,86,123,136],[17,21,29,33]],
    ['4-6a','4 e 5 anos',[65,81,117,131],[17,20,27,29]],['6-8a','6 e 7 anos',[59,74,111,123],[16,18,24,27]],
    ['8-12a','8 a 11 anos',[52,67,103,115],[14,16,22,25]]],
  adolescente:[['12-15a','12 a 14 anos',[47,62,96,108],[12,15,21,23]],['15-18a','15 a 17 anos',[43,58,92,104],[11,13,19,22]]]
}
const ADULTO={pas:[90,139],pad:[60,89],fc:[60,100],fr:[12,20]}
const COMUM={sat:[95,100],t:[35.5,37.7]}
const idadeDe=p=>(IDADES[p?.faixa]||[]).find(x=>x[0]===p?.idade)
const precisaIdade=p=>!!IDADES[p?.faixa]&&!idadeDe(p)
function lerVital(k,raw){
  const s=String(raw??'').trim().replace(',','.');if(!s)return null
  if(k==='pa'){
    let m=s.match(/^(\d{1,3})\s*[x\/\s]\s*(\d{1,3})$/i);if(!m)return{erro:'Use 120x80'}
    let a=+m[1],b=+m[2];if(a<=30&&b<=20){a*=10;b*=10}   // "12x8" = 120x80
    if(a<50||a>300||b<20||b>200||b>=a)return{erro:'PA fora do intervalo plausível'}
    return{pas:a,pad:b,texto:a+'x'+b}
  }
  const n=Number(s),lim={fc:[30,250],fr:[5,90],sat:[50,100],t:[30,45]}[k]
  if(!Number.isFinite(n)||n<lim[0]||n>lim[1]||(k!=='t'&&!Number.isInteger(n)))return{erro:'Valor fora do intervalo plausível'}
  return{n,texto:String(n).replace('.',',')}
}
// '' = sem classificação. Pediátrico: fora de p10-p90 = limítrofe; fora de p1-p99 = baixo/alto. PA pediátrica não é classificada.
function classificar(k,v,perfil){
  if(!v||v.erro||!perfil?.faixa)return ''
  const um=(x,l)=>x<l[0]?'baixo':x>l[1]?'alto':'normal'
  if(COMUM[k])return um(v.n,COMUM[k])
  if(IDADES[perfil.faixa]){
    const id=idadeDe(perfil);if(!id||k==='pa')return ''
    const [p1,p10,p90,p99]=k==='fc'?id[2]:id[3]
    return v.n<p1?'baixo':v.n>p99?'alto':v.n<p10||v.n>p90?'limitrofe':'normal'
  }
  if(k==='pa'){const s=um(v.pas,ADULTO.pas),d=um(v.pad,ADULTO.pad);return s==='baixo'||d==='baixo'?'baixo':s==='alto'||d==='alto'?'alto':'normal'}
  return um(v.n,ADULTO[k])
}
// Só o que o médico preencheu; vazio = não aferido (nunca "normal").
function textoVitais(vit){
  return VITAIS.map(([k,l,,u])=>{const v=lerVital(k,vit[k]);if(!v||v.erro)return '';const tx=k==='pa'?v.texto:v.texto;return (k==='t'?'T':l)+' '+tx+(u==='%'?'%':' '+u)}).filter(Boolean).join(', ')
}

// ───── perguntas ─────
// tipo: sn (sim/não) | num | escolha | intensidade. ask: como o médico costuma perguntar. dito: afirmação espontânea do paciente.
const Q=(id,curta,texto,tipo,extra)=>Object.assign({id,curta,texto,tipo},extra)
const ESSENCIAIS=[
  Q('alergia','Alergias','Tem alergia a algum remédio?','sn',{ask:/alergi/,valorTexto:true,dito:/\balergic[oa] a\b|\btenho alergia\b/,nega:/nao tenho alergia|sem alergia|nenhuma alergia/}),
  Q('comorb','Comorbidades','Tem alguma doença?','sn',{ask:/\b(alguma doenca|problema de saude|comorbidade|pressao alta|diabetes)\b/,valorTexto:true,dito:/\b(tenho|sou) (pressao alta|hiperten\w+|diabet\w+|asma|dpoc)\b/}),
  Q('medic','Medicações','Usa algum remédio todo dia?','sn',{ask:/\b(remedio|medicamento|medicacao)\b.*\b(todo dia|continuo|uso)\b|\b(toma|usa)\b.*\b(remedio|medicamento|medicacao)\b/,valorTexto:true,dito:/\btomo\b.*\b(losartana|metformina|remedio|medicamento|comprimido)\b/}),
  Q('antec','Antecedentes','Já fez cirurgia ou ficou internado?','sn',{ask:/\b(cirurgia|internad\w+|operou|internou)\b/,valorTexto:true,opcional:true})
]
const PROTOCOLOS={
  geca:{id:'geca',titulo:'GECA',cid:'A09',nome:'Gastroenterocolite aguda',gatilho:/\bdiarrei\w*|gastroenterite|fezes (moles|liquidas)|evacuac\w* liquidas?/,perguntas:[
    Q('sangue','Sangue, muco ou pus','Tem sangue, muco ou pus nas fezes?','sn',{alarme:true,ask:/\b(sangue|muco|pus|catarro)\b.*\b(fezes|coco)\b|\b(fezes|coco)\b.*\b(sangue|muco|pus)\b|\btem (sangue|muco|pus)\b/,dito:/\b(sangue|muco|pus) (nas? fezes|no coco)\b|diarreia com (sangue|muco|pus)/}),
    Q('tempo','Tempo de evolução','Há quanto tempo começou?','tempo',{ask:/\b(ha|faz) quanto tempo\b|\bdesde quando\b|quando comecou/,dito:/\b(desde (ontem|hoje|anteontem|segunda|terca|quarta|quinta|sexta|sabado|domingo)|(?:ha|faz) (\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete) (dia|dias|hora|horas|semana|semanas))\b/}),
    Q('febre','Febre','Teve febre?','sn',{alarme:true,num:{rotulo:'°C',min:34,max:43},ask:/\bfebre\b/,dito:/\b(tive|estou com|to com|teve) febre\b|\bfebre\b(?! nao)/,nega:/\b(nao (tive|teve|tenho|estou com)|sem|nega) febre\b/}),
    Q('dorabd','Dor abdominal','Está com dor na barriga?','sn',{ask:/\bdor\b.*\b(barriga|abdom\w+)\b|\bcolica/,dito:/\bdor (na|de) barriga\b|\bdor abdominal\b|\bcolicas?\b/,nega:/\b(sem|nao tenho|nega) dor\b/,intensidade:true}),
    Q('evac','Evacuações por dia','Quantas vezes por dia?','num',{ask:/\bquantas vezes\b|\bquantas evacuac/,dito:/\b(\d+|uma|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) vezes (ao|por) dia\b/}),
    Q('liquido','Tolera líquidos','Está conseguindo tomar líquido?','sn',{alarme:true,alarmeSe:'nao',ask:/\b(liquido|agua|beber|hidrata)\w*/,dito:/\bconsigo (tomar|beber)\b/,nega:/\bnao (consigo|consegue) (tomar|beber)\b/}),
    Q('vomito','Vômitos','Teve vômito?','sn',{ask:/\bvomit\w+/,dito:/\bvomit(ei|ando|o|ou)\b|\b(com|tive) vomitos?\b/,nega:/\b(sem|nao) vomit\w*|nega vomit/}),
    Q('urina','Urina diminuída','Está urinando menos?','sn',{alarme:true,ask:/\b(urin|xixi)\w*/,dito:/\burinando (menos|pouco)\b|pouco xixi/,nega:/urinando normal/})
  ]},
  resp:{id:'resp',titulo:'Quadro respiratório',cid:'',nome:'Tosse / falta de ar (hipótese a definir)',gatilho:/\btosse\b|falta de ar|dispneia|chiad\w*|chiando|catarro/,perguntas:[
    Q('subita','Início súbito','A falta de ar começou de repente?','sn',{alarme:true,ask:/\b(de repente|subit\w+|do nada)\b/,dito:/\bde repente\b|\bsubit\w+/,nega:/aos poucos|devagar/}),
    Q('esforco','Aos esforços','Piora quando faz esforço?','sn',{ask:/\besforco\b|\b(sobe|subindo|anda|andando|caminha\w*)\b.*\b(cansa|falta|piora)\b|\b(cansa|falta de ar)\b.*\b(escada|andar|esforco)\b/,dito:/\b(quando|ao) (subo|ando|faco|subir|andar)\b|aos esforcos/}),
    Q('tosse','Tosse com catarro','A tosse é seca ou com catarro?','escolha',{opcoes:['Seca','Com catarro'],ask:/\b(catarro|seca|secrecao|escarro)\b/,dito:/\btosse seca\b|\b(com|muito) catarro\b|catarro (amarelo|verde|branco)/}),
    Q('febre','Febre','Teve febre?','sn',{num:{rotulo:'°C',min:34,max:43},ask:/\bfebre\b/,dito:/\b(tive|estou com|to com|teve) febre\b/,nega:/\b(nao (tive|teve|tenho|estou com)|sem|nega) febre\b/}),
    Q('dorpeito','Dor no peito','Tem dor no peito?','sn',{alarme:true,ask:/\bdor\b.*\b(peito|torax|respirar)\b/,dito:/\bdor (no peito|toracica|ao respirar)\b/,nega:/sem dor no peito|nao (tenho|sinto) dor no peito/}),
    Q('hemoptise','Sangue no catarro','Saiu sangue no catarro?','sn',{alarme:true,ask:/\bsangue\b.*\b(catarro|tosse|escarro)\b|\bcatarro\b.*\bsangue\b/,dito:/\b(catarro|tosse) com sangue\b|tossindo sangue/}),
    Q('tempo','Tempo de evolução','Há quanto tempo começou?','tempo',{ask:/\b(ha|faz) quanto tempo\b|\bdesde quando\b|quando comecou/,dito:/\b(desde (ontem|hoje|anteontem|segunda|terca|quarta|quinta|sexta|sabado|domingo)|(?:ha|faz) (\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete) (dia|dias|hora|horas|semana|semanas))\b/}),
    Q('chiado','Chiado','Tem chiado no peito?','sn',{ask:/\bchia\w+/,dito:/\bchiado\b|chiando/,nega:/sem chiado|nao chia/})
  ]}
}
const MAX_PERGUNTAS=3   // CLAUDE.md: no máximo três perguntas prioritárias ao mesmo tempo
const perguntasDe=hips=>{const vistas=new Set();return hips.flatMap(h=>PROTOCOLOS[h]?.perguntas||[]).filter(q=>!vistas.has(q.id)&&vistas.add(q.id))}

// ───── leitura da conversa (sem rótulo de quem falou) ─────
const NUMS={zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10}
const SIM=/^(sim|isso|tive|tenho|teve|tem|uhum|aham|claro|bastante|muito|um pouco|um pouquinho|com|quando|sinto|estou|to|consigo)\b/
const NAO=/^(nao|nem|nada|nunca|nenhum\w*)\b/
const INCERTO=/\b(nao sei|talvez|acho que|mais ou menos|as vezes|nao lembro)\b/
const PERGUNTA=/\?\s*$|^(e |mas )?(voce |o senhor |a senhora )?(tem|teve|sente|sentiu|esta|ta|usa|toma|consegue|saiu|piora|comecou|a tosse|a falta|quantas|quanto|ha quanto|faz quanto|desde quando)\b.*(\?|$)/
function ehPergunta(linha,pergs){const t=norm(linha).replace(/^(medic[oa]|paciente):\s*/,'');return /\?\s*$/.test(t)||(PERGUNTA.test(t)&&!SIM.test(t.replace(/^(tem|teve|esta|ta) /,'x '))&&pergs.some(q=>q.ask?.test(t))&&!/^(tenho|tive|estou|to)\b/.test(t))}
function numero(t){const meio=t.match(/\b(trinta e (um|dois|tres|quatro|cinco|seis|sete|oito|nove)|quarenta)( e meio)?\b/);if(meio){const base=meio[1]==='quarenta'?40:30+NUMS[meio[2]];return base+(meio[3]?0.5:0)}
  const m=t.match(/\b(\d{1,3}(?:[.,]\d)?)\b( e meio)?/);if(m)return Number(m[1].replace(',','.'))+(m[2]?0.5:0)
  const w=t.match(/\b(uma|um|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/);return w?NUMS[w[1]]:null}
function valorDe(q,t,{resposta,original}){
  const bruto=String(original||t).trim().replace(/^(sim|isso)[,. ]*/i,'').replace(/[.!]+$/,'')
  if(INCERTO.test(t))return null
  if(q.tipo==='tempo'){const m=t.match(/\b(?:desde \w+|(?:ha |faz )?(?:\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez) (?:dias?|horas?|semanas?|mes(?:es)?))\b/);return m?{v:m[0]}:resposta&&/^(ontem|hoje|anteontem)\b/.test(t)?{v:'desde '+t.match(/^\w+/)[0]}:null}
  if(q.tipo==='num'){const n=numero(t);return n===null||n>60?null:{v:String(n)}}
  if(q.tipo==='escolha'){if(/\bseca\b/.test(t))return{v:'Seca'};if(/catarro|secrecao|escarro/.test(t))return NAO.test(t)?{v:'Seca'}:{v:'Com catarro',extra:(t.match(/amarel\w+|verde\w*|branc\w+/)||[])[0]};return null}
  let v=null
  if(q.nega?.test(t))v='Não'
  else if(resposta&&NAO.test(t))v='Não'
  else if(q.dito?.test(t))v=/^nao\b/.test(t)?'Não':'Sim'
  else if(resposta&&SIM.test(t))v='Sim'
  // Resposta com só o nome ("Losartana.", "Dipirona."): fica A CONFIRMAR, nunca como certa.
  if(!v&&resposta&&q.valorTexto&&t.split(' ').length<=3&&!/^(vou|deixa|pode|espera|ta|ok|okay|entao|certo|bom|agora|vamos|hum|ah)\b/.test(t))return{v:'Sim',extra:bruto,confirmar:true}
  if(!v)return null
  const out={v};if(q.num){const n=numero(t);if(v==='Sim'&&n!==null&&n>=q.num.min&&n<=q.num.max)out.extra=String(n).replace('.',',')+' '+q.num.rotulo}
  if(q.valorTexto&&v==='Sim')out.extra=bruto||undefined
  return out
}
function novoEstado(){return{perfil:{},vitais:{},hipoteses:[],descartadas:[],respostas:{},pendente:null,linhas:0,historico:[]}}
function todas(estado){return[...ESSENCIAIS,...perguntasDe(estado.hipoteses)]}
function gravar(estado,id,resp){
  const atual=estado.respostas[id]
  if(atual&&atual.origem==='clique'&&resp.origem!=='clique')return false   // clique do médico prevalece sobre a escuta
  estado.historico.push({id,antes:atual||null});estado.respostas[id]=resp;return true
}
function desfazer(estado,id){for(let i=estado.historico.length-1;i>=0;i--){const h=estado.historico[i];if(h.id===id){if(h.antes)estado.respostas[id]=h.antes;else delete estado.respostas[id];estado.historico.splice(i,1);return true}}return false}
function ouvir(estado,linha){
  const t=norm(linha).replace(/^(medic[oa]|paciente):\s*/,'').replace(/[.!]+$/,'');if(!t)return[]
  estado.linhas++
  const marcadas=[]
  // 1) queixa ativa hipótese (no máximo duas; descartada pelo médico não volta)
  const pergunta=ehPergunta(linha,[...ESSENCIAIS,...Object.values(PROTOCOLOS).flatMap(p=>p.perguntas)])
  if(!pergunta)for(const p of Object.values(PROTOCOLOS))if(p.gatilho.test(t)&&!/\b(nao|sem|nega)\b[^,.]{0,20}(diarrei|tosse|falta de ar)/.test(t)&&!estado.hipoteses.includes(p.id)&&!estado.descartadas.includes(p.id)&&estado.hipoteses.length<2)estado.hipoteses.push(p.id)
  const pergs=todas(estado)
  if(pergunta){estado.pendente={ids:pergs.filter(q=>q.ask?.test(t.replace(/\?$/,''))).map(q=>q.id),linha:estado.linhas,pergunta:linha};return marcadas}
  // 2) resposta curta à pergunta que acabou de ser feita (até duas falas depois)
  const pend=estado.pendente&&estado.linhas-estado.pendente.linha<=1?estado.pendente:null
  estado.pendente=null
  if(pend)for(const id of pend.ids){const q=pergs.find(x=>x.id===id);if(!q)continue;const r=valorDe(q,t,{resposta:true,original:linha});if(r&&gravar(estado,id,{...r,origem:'conversa',frase:(pend.pergunta+' → '+linha).trim()}))marcadas.push(id)}
  // 3) fala espontânea
  for(const q of pergs){if(marcadas.includes(q.id)||estado.respostas[q.id])continue
    if(!(q.dito?.test(t)||q.nega?.test(t)))continue
    const r=valorDe(q,t,{resposta:false,original:linha});if(r&&gravar(estado,q.id,{...r,origem:'conversa',frase:linha.trim()}))marcadas.push(q.id)}
  return marcadas
}
const abertas=estado=>perguntasDe(estado.hipoteses).filter(q=>!estado.respostas[q.id])
const emFoco=estado=>abertas(estado).slice(0,MAX_PERGUNTAS)
const ehAlarme=(q,r)=>!!(q.alarme&&r&&r.v===(q.alarmeSe==='nao'?'Não':'Sim'))
function alarmes(estado){
  const out=perguntasDe(estado.hipoteses).filter(q=>ehAlarme(q,estado.respostas[q.id])).map(q=>q.curta+': '+estado.respostas[q.id].v)
  for(const[k,l]of VITAIS){const v=lerVital(k,estado.vitais[k]),c=classificar(k,v,estado.perfil);if(c==='baixo'||c==='alto')out.push(l+' '+v.texto+' ('+c+')')}
  return out
}
function antesDeLiberar(estado){
  const faltam=[...ESSENCIAIS.filter(q=>!q.opcional),...perguntasDe(estado.hipoteses)].filter(q=>!estado.respostas[q.id]||estado.respostas[q.id].confirmar)
  faltam.sort((a,b)=>(b.alarme?1:0)-(a.alarme?1:0))
  return{perguntas:faltam.map(q=>q.curta),vitais:VITAIS.filter(([k])=>!String(estado.vitais[k]||'').trim()).map(v=>v[1])}
}
return{norm,SEXOS,FAIXAS,VITAIS,IDADES,idadeDe,precisaIdade,ESSENCIAIS,PROTOCOLOS,MAX_PERGUNTAS,modeloExame,podeGestar,lerVital,classificar,textoVitais,perguntasDe,novoEstado,ouvir,gravar,desfazer,abertas,emFoco,ehAlarme,alarmes,antesDeLiberar}
})
