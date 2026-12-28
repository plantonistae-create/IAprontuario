/* NEXA Radar guiado: lógica pura: sem rede, sem DOM, sem chamada paga, sem escrita no prontuário.
 * Conteúdo clínico em nexa-radar-roteiros.js. Faixas de vitais, avisos combinados e os 48 roteiros aprovados pelo proprietário em 25/12/2026. */
(function(root,factory){const no=typeof module==='object'&&module.exports;const api=factory(no?require('./nexa-radar-roteiros.js'):root.NexaRadarRoteiros);if(no)module.exports=api;else root.NexaRadarGuiadoCore=api})(globalThis,dados=>{
'use strict'
const {BANCO,ROTEIROS,FONTES,VERSAO}=dados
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
const ehCrianca=p=>['lactente','crianca'].includes(p?.faixa)
// Só esconde quando o perfil EXCLUI. Perfil desconhecido continua mostrando.
function cabe(so,p={}){
  if(so==='gestavel')return !(p.sexo==='M'||p.gestante==='nao'||(p.faixa&&!['adolescente','adulto'].includes(p.faixa)))
  if(so==='mulher')return p.sexo!=='M'
  if(so==='homem')return p.sexo!=='F'
  if(so==='crianca')return !p.faixa||ehCrianca(p)
  if(so==='adulto')return !ehCrianca(p)
  return true
}

// ───── sinais vitais ─────
const VITAIS=[['pa','PA','120x80','mmHg'],['fc','FC','88','bpm'],['fr','FR','18','irpm'],['sat','Sat','97','%'],['t','T','36,8','°C']]
// Idade fina: [p1,p10,p90,p99] de Fleming et al., Lancet 2011;377:1011-18, Web Tables 4 e 5.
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
const ANOS={'0-3m':0,'3-6m':0,'6-9m':0,'9-12m':0,'12-18m':1,'18-24m':1,'2-3a':2,'3-4a':3,'4-6a':4,'6-8a':6,'8-12a':8,'12-15a':12,'15-18a':15}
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
// Faixa = [baixo até, limítrofe baixo até, normal até, limítrofe alto até]; acima do último = alto.
const faixa=(n,[b,lb,nm,la])=>n<=b?'baixo':n<=lb?'limitrofe':n<=nm?'normal':n<=la?'limitrofe':'alto'
const ADULTO={fc:[40,50,90,110],fr:[8,11,20,20],sat:[93,95,100,100],t:[35,35,37.3,38]}   // NEWS2 + SBP (febre > 37,3)
const DPOC_SAT=[85,87,100,100]   // NEWS2, escala 2: só quando o médico marca que retém CO2
const CRIANCA={sat:[91,95,100,100],t:[35,35,37.3,38.9]}
const pam=v=>(v.pas+2*v.pad)/3
// '' = sem classificação (nunca "normal" por falta de dado).
function classificar(k,v,perfil){
  if(!v||v.erro||!perfil?.faixa)return ''
  const ped=IDADES[perfil.faixa],id=idadeDe(perfil),anos=id?ANOS[id[0]]:null
  if(!ped){
    if(k==='pa'){
      if(v.pas<=90||pam(v)<65)return 'baixo'
      if(perfil.gestante==='sim'&&(v.pas>=140||v.pad>=90))return 'alto'
      if(v.pas>=180||v.pad>=110)return 'alto'
      return v.pas>=140||v.pad>=90||v.pas<=100?'limitrofe':'normal'
    }
    return faixa(v.n,k==='sat'&&perfil.co2==='sim'?DPOC_SAT:ADULTO[k])
  }
  if(CRIANCA[k])return faixa(v.n,CRIANCA[k])
  if(!id)return ''
  if(k==='pa'){
    const min=anos<1?70:anos<=10?70+2*anos:90
    if(v.pas<min)return 'baixo'
    if(perfil.gestante==='sim'&&(v.pas>=140||v.pad>=90))return 'alto'
    if(anos<1)return ''
    if(v.pas>=140||v.pad>=90)return 'alto'
    if(v.pas>=120||v.pad>=80)return 'limitrofe'
    return anos>=12?'normal':''   // 1 a 11 anos abaixo de 120x80: depende de percentil por sexo, idade e altura
  }
  const [p1,p10,p90,p99]=k==='fc'?id[2]:id[3]
  if(ehCrianca(perfil))return v.n<p10?'baixo':v.n>p90?'alto':'normal'   // decisão do proprietário: avisar mais cedo em lactente e criança
  return v.n<p1?'baixo':v.n>p99?'alto':v.n<p10||v.n>p90?'limitrofe':'normal'
}
// Só o que o médico preencheu; vazio = não aferido (nunca "normal").
function textoVitais(vit){
  return VITAIS.map(([k,l,,u])=>{const v=lerVital(k,vit[k]);if(!v||v.erro)return '';const tx=k==='pa'?v.texto:v.texto;return (k==='t'?'T':l)+' '+tx+(u==='%'?'%':' '+u)}).filter(Boolean).join(', ')
}

// ───── perguntas ─────
const Q=(id,[curta,texto,tipo,extra])=>Object.assign({id,curta,texto,tipo},extra)
const REMEDIO='(?:remedios?|medicamentos?|medicac(?:ao|oes))'
const medContinuo=new RegExp(
  '^(?!.*\\b(?:dor|nov[oa]|ultimos? dias?|hoje|ontem|recentemente|chegou a|tomou|usou|alergias?|alergic[oa]|parou|esqueceu)\\b).*\\b(?:'+
  REMEDIO+'\\b.*\\b(?:todos? (?:os )?dias?|continu[oa]|diariamente|regularmente|de rotina)|'+
  'uso continuo de (?:algum |alguma )?'+REMEDIO+'|'+
  '(?:toma|usa|faz uso de) (?:algum|alguma|que|quais|qual) '+REMEDIO+'(?!\\b.*\\b(?:para|pra|pro)\\b)|'+
  '(?:qual|quais) '+REMEDIO+' (?:voce )?(?:toma|usa))\\b'
)
const ESSENCIAIS=[
  Q('alergia',['Alergias','Tem alergia a algum remédio?','sn',{ask:/\balergias?\b|\b(?:e|era) alergic[oa]\b|\balergic[oa] a\b/,valorTexto:true,dito:/\b(sou )?alergic[oa] a\b|\btenho alergia\b/,nega:/^(?:eu )?(?:sem alergias?|nenhuma alergia|alergia nao|nao tenho (?:nenhuma )?alergia|nao sou alergic[oa])$/}]),
  Q('comorb',['Comorbidades','Tem alguma doença?','sn',{ask:/\b(alguma doenca|doenca (cronica|de base)|problemas? de saude|comorbidades?|pressao alta|hipertens[oa])\b/,valorTexto:true,dito:/\b(tenho|sou) (pressao alta|hiperten\w+|diabet\w+|asma\w*|dpoc|enfisema)\b/,nega:/^(?:eu )?(nao tenho (nenhuma |nenhum )?(doenca(?: cronica)?|problema de saude)|nenhuma doenca|sem comorbidades?)$/}]),
  Q('medic',['Medicações','Usa algum remédio todo dia?','sn',{ask:medContinuo,valorTexto:true,dito:/\b(?:tomo|uso)\b.*\b(?:losartana|enalapril|metformina|sinvastatina|puran|insulina)\b|\bfaco uso continuo\b/,nega:/^(?:eu )?(?:nao (?:tomo|uso) (?:nenhum |nenhuma )?|nenhum |nenhuma )(?:remedios?|medicamentos?|medicacao)$/}]),
  Q('antec',['Antecedentes','Já fez cirurgia ou ficou internado?','sn',{ask:/^(?!.*\b(barriga|abdom\w+|asma|ultimo[s]?|recente)\b).*\b(?:(?:fez|teve|passou por|precisou de) (?:alguma |uma )?(?:cirurgia|operacao)|ficou (?:internad\w+|hospitalizad\w+)|ja (?:operou|internou|foi operad\w+|foi internad\w+|precisou (?:operar|internar|ser internad\w+)))\b/,valorTexto:true,opcional:true,dito:/\b(?:fiz (?:uma |alguma )?(?:cirurgia|operacao)|fui operad\w+|fui internad\w+|fiquei internad\w+)\b/}])
]
const BANCOQ=Object.fromEntries(Object.entries(BANCO).map(([id,q])=>[id,Q(id,q)]))
const montaQ=x=>{const m=x.match(/^([!~*]*)(\w+)(?:<(\w+))?$/);return{...BANCOQ[m[2]],alarme:m[1].includes('!'),risco:m[1].includes('*'),semFonte:m[1].includes('~'),depende:m[3]||null}}
const PROTOCOLOS=Object.fromEntries(ROTEIROS.map(r=>[r.id,{...r,perguntas:r.p.map(montaQ),escuta:(r.escuta||[]).map(montaQ)}]))
const MAX_PERGUNTAS=5   // decisão do proprietário, registrada no CLAUDE.md
const MAX_HIPOTESES=2
// Une as hipóteses intercalando; pergunta repetida aparece uma vez, com alarme se for alarme em qualquer uma.
function perguntasDe(hips,estado){
  const listas=hips.map(h=>PROTOCOLOS[h]?.perguntas||[]),out=[],por={}
  for(let i=0;i<Math.max(0,...listas.map(l=>l.length));i++)for(const l of listas){const q=l[i];if(!q)continue
    if(por[q.id]){por[q.id].alarme=por[q.id].alarme||q.alarme;por[q.id].risco=por[q.id].risco||q.risco;if(!q.depende)por[q.id].depende=null}
    else out.push(por[q.id]={...q})}
  if(!estado)return out
  const p=estado.perfil||{}
  return out.filter(q=>{
    if(q.id==='gravida'&&p.gestante)return false
    if(!cabe(q.so,p))return false
    if(!q.depende)return true
    return estado.respostas[q.depende]?.v==='Sim'||(q.depende==='gravida'&&p.gestante==='sim')
  })
}

// ───── leitura da conversa (sem rótulo de quem falou) ─────
const NUMS={zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,doze:12,quinze:15,vinte:20,trinta:30}
const SIM=/^(sim|isso|tive|tenho|teve|tem|uhum|aham|claro|bastante|muito|um pouco|um pouquinho|com|quando|sinto|estou|to|consigo|consegue|foi|fica)\b|^(e|ja)( sim| tive| teve| fiz)?(,|$)/
const NAO=/^(nao|nem|nada|nunca|nenhum\w*|negativo)\b/
const INCERTO=/\b(nao sei|sei la|talvez|acho que|mais ou menos|as vezes|nao lembro|nao me lembro|nao tenho certeza|nao entendi)\b/
const ENROLA=/^(vou|deixa|pode|espera|ta bom|ta certo|ok|okay|entao|certo|bom|agora|vamos|hum|ah|obrigad\w+|entendi|olha|pera|veja|beleza|perfeito)\b/
const SIM_TEXTO=/^(?:sim\b|isso\b|(?:tenho|tive|tomo|uso|ja(?: fiz| tive| operei)?|fiz|operei|aham|uhum|claro|e)(?: sim)?$)/
const NAO_TEXTO=/^(?:nao|nem|nada|nunca|nenhum\w*|negativo)(?:,|$)|^(?:nao|nunca) (?:tenho|tive|tomo|uso|fiz|operei)$/
// Hesitação sem conteúdo: nem responde, nem encerra a pergunta pendente.
const FRAGMENTO=/^(?:e (?:ta|esta|tem)|hum+|hm+|ah+|ta (?:certo|bom|ok)|tudo bem|certo|ok|okay|entendi|deixa eu ver|pera(?: ai)?|espera(?: ai)?|entao|bom|beleza|perfeito)[,.!? ]*$/
const PERGUNTA=/^(?:(?:e|mas) )?(?:voce |o senhor |a senhora |ele |ela )?(?:tem|teve|sente|sentiu|esta|ta|usa|toma|tomou|faz uso|fez|consegue|saiu|piora|comecou|vomitou|chegou a|ja (?:fez|teve|operou|foi|passou|precisou)|e (?:alergic[oa]|hipertens[oa])|alguma (?:alergia|doenca)|a tosse|a falta|(?:o )?nariz (?:ta |esta )?(?:escorrendo|entupido)|quantas|quantos|quanto|qual|quando|ha quanto|faz quanto|desde quando|desde que dia|seca ou com catarro)\b/
const QTODAS=[...ESSENCIAIS,...Object.values(BANCOQ)]
const limpa=l=>norm(l).replace(/^(medic[oa]|profissional|paciente|acompanhante):\s*/,'')
function ehPergunta(linha){
  const t=limpa(linha)
  if(/\?\s*$/.test(t)||/^(?:a tosse e )?seca ou com catarro[.!]?$/.test(t))return true
  if(/[.!]\s*$/.test(t))return false
  return PERGUNTA.test(t)&&(QTODAS.some(q=>q.ask?.test(t))||queixasDe(t).length>0)
}
// Orações: a negação só vale dentro da própria oração.
const oracoes=t=>t.split(/[,.;!]+| mas | porem | so que | e (?=(?:tenho|tive|estou|to|sinto|teve|tem|esta|ta)\b)/).map(s=>s.trim()).filter(Boolean)
const NEGADO=/\b(nao|sem|nega|nem|nunca)\b(?! (melhora|melhorou|passa|passou|para|parou|aguent\w+|cede)\b)/
// Procura a expressão e diz se ela foi negada: 'Sim' | 'Não' | null.
function polar(re,t){
  if(!re)return null
  for(const o of oracoes(t)){
    const m=o.match(re);if(!m)continue
    const naoDepois=/^\s+nao$/.test(o.slice(m.index+m[0].length))&&!NEGADO.test(m[0])
    return NEGADO.test(o.slice(0,m.index))||naoDepois?'Não':'Sim'
  }
  return null
}
// Fala sobre outra pessoa não vale para o paciente. Acompanhante de criança ou idoso fala do próprio paciente.
function deTerceiro(t,p){
  if(/\b(minha|meu) (mae|pai|avo)\b/.test(t))return p?.faixa!=='idoso'
  if(/\b(minha|meu|minhas|meus) (filh\w+|net\w+|bebe)\b/.test(t))return !ehCrianca(p)&&p?.faixa!=='adolescente'
  return /\b(minha|meu) (irma\w*|ti[oa]|prim[oa]|sogr\w+|marido|espos\w+|mulher|vizinh\w+|namorad\w+|amig\w+|cunhad\w+)\b|\b(na|da) (minha )?familia\b/.test(t)
}
function numero(t){
  const meio=t.match(/\b(trinta e (um|dois|tres|quatro|cinco|seis|sete|oito|nove)|quarenta)( e meio)?\b/)
  if(meio)return(meio[1]==='quarenta'?40:30+NUMS[meio[2]])+(meio[3]?0.5:0)
  const m=t.match(/\b(\d{1,3}(?:[.,]\d)?)\b( e meio)?/);if(m)return Number(m[1].replace(',','.'))+(m[2]?0.5:0)
  const w=t.match(/\b(uma|um|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|doze|quinze|vinte|trinta)\b/);return w?NUMS[w[1]]:null
}
const QTD='(?:\\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta)'
const DUR=new RegExp('\\b(?:desde (?:ontem|hoje|anteontem|segunda|terca|quarta|quinta|sexta|sabado|domingo|cedo|manha)|(?:ha |faz |tem )?(?:uns |umas |mais de |quase )?'+QTD+' (?:minutos?|dias?|horas?|semanas?|mes(?:es)?|anos?))\\b')
const HORA=/\b(?:(?:as |umas )(?:\d{1,2})(?::\d{2}| ?h(?:oras)?(?: ?\d{2})?)?|\d{1,2}(?::\d{2}| ?h\d{0,2}))(?: da (?:manha|tarde|noite))?/
const bruto=s=>String(s).trim().replace(/^(m[eé]dic[oa]|profissional|paciente|acompanhante):\s*/i,'').replace(/^(sim|isso)\b[,. ]*/i,'').replace(/[.!]+$/,'')
function valorDe(q,t,{resposta,original}){
  if(INCERTO.test(t)&&!q.nega?.test(t))return null
  if(q.tipo==='tempo'){
    if(q.id==='tempo'&&/\b(tomo|uso|tomei|tomando|usando|fumo|bebo|operei|sou|diagnostic\w+|tenho (pressao|diabetes|asma))\b/.test(t))return null
    const m=t.match(DUR),h=resposta&&t.match(HORA)
    if(h&&(!m||/ da |^as /.test(h[0])))return{v:h[0]}
    if(m)return{v:m[0]}
    if(!resposta)return null
    const dia=t.match(/^(?:foi |comecou )?(ontem|hoje|anteontem|agora)\b/)
    return dia?{v:dia[1]}:null
  }
  if(q.tipo==='num'){const n=numero(t);return n===null||n>(q.max||60)?null:{v:String(n)}}
  if(q.tipo==='texto')return resposta&&!ENROLA.test(t)&&!NAO.test(t)&&t.split(' ').length<=12?{v:bruto(original)}:null
  if(q.tipo==='escolha'){
    const nota=q.dor&&!NAO.test(t)&&(t.match(/(?:^|[^\w.,])(\d{1,2}|zero|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)(?: (?:de|em) | *\/ *)(?:10|dez)\b/)||(resposta&&t.match(/^(?:agora[ ,]+)?(?:(?:ta|esta) (?:em )?|uns |um |e |nota )?(\d{1,2}|zero|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)$/)))
    const n=nota?(NUMS[nota[1]]??Number(nota[1])):null,nt=n!==null&&n<=10?n+'/10':null
    for(const[l,re]of q.ops){const s=/^Não/.test(l)?(re.test(t)?'Sim':null):polar(re,t);if(s==='Sim')return{v:l,extra:nt||(q.detalhe&&(t.match(q.detalhe)||[])[0])||undefined}}
    return nt?{v:nt}:null   // nota falada fica como nota: nunca vira fraca/moderada/forte
  }
  // Desejo de vomitar e quase vômito não caracterizam vômito ocorrido.
  const relato=q.id==='vomito'?t.replace(/\b(?:(?:vontade|ansia) de|quase) vomit\w+\b/g,''):t
  let v=q.nega?.test(t)?'Não':polar(q.dito,relato),confirmar
  if(q.id==='vomito'&&!v&&(relato!==t||/\b(enjoo|enjoad[oa]|nausea)\b/.test(t))&&!/^nao(?:,|$)/.test(t))return null
  const n=q.num?numero(t):null,noIntervalo=n!==null&&n>=q.num?.min&&n<=q.num?.max
  if(!v&&resposta&&!q.multi&&noIntervalo&&n>=37.4)v='Sim'
  if(!v&&resposta&&(q.valorTexto?NAO_TEXTO:NAO).test(t))v='Não'
  if(!v&&resposta&&q.familia&&deTerceiro(t,{}))v='Sim'            // "Alguém da família teve infarto?" "Meu pai."
  if(!v&&resposta&&!q.multi&&(q.valorTexto?SIM_TEXTO:SIM).test(t))v='Sim'
  // Resposta com só o nome ("Losartana."): fica A CONFIRMAR, nunca como certa.
  if(!v&&resposta&&!q.multi&&q.valorTexto&&/^[a-z][a-z0-9-]*(?: [a-z0-9-]+){0,2}$/.test(t)&&!NEGADO.test(t)&&!ENROLA.test(t)&&!PERGUNTA.test(t)&&!SIM.test(t)&&!queixasDe(t).length)return{v:'Sim',extra:bruto(original),confirmar:true}
  if(!v)return null
  const out={v};if(confirmar)out.confirmar=true
  if(v==='Sim'&&noIntervalo)out.extra=String(n).replace('.',',')+' '+q.num.rotulo
  if(q.valorTexto&&v==='Sim')out.extra=bruto(original)||undefined
  return out
}
function novoEstado(){return{perfil:{},vitais:{},hipoteses:[],sugeridas:[],descartadas:[],respostas:{},puladas:[],pendente:null,linhas:0,historico:[]}}
// Só escuta: fora das perguntas e do "Antes de liberar", mas vale para alarmes e avisos quando alguém diz.
function escutaDe(estado){const ja=new Set(perguntasDe(estado.hipoteses,estado).map(q=>q.id)),out=[];for(const h of estado.hipoteses)for(const q of PROTOCOLOS[h].escuta)if(!ja.has(q.id)){ja.add(q.id);out.push(q)}return out}
const todas=estado=>[...ESSENCIAIS,...perguntasDe(estado.hipoteses,estado),...escutaDe(estado)]
function gravar(estado,id,resp){
  const atual=estado.respostas[id]
  if(atual&&atual.origem==='clique'&&resp.origem!=='clique')return false   // clique do médico prevalece sobre a escuta
  estado.historico.push({id,antes:atual||null});estado.respostas[id]=resp;return true
}
function desfazer(estado,id){for(let i=estado.historico.length-1;i>=0;i--){const h=estado.historico[i];if(h.id===id){if(h.antes)estado.respostas[id]=h.antes;else delete estado.respostas[id];estado.historico.splice(i,1);return true}}return false}
// Quais queixas a fala abre. Emergência primeiro; as "fracas" (vômito, febre, mal-estar) só quando não há outra.
function queixasDe(t){
  const l=ROTEIROS.filter(r=>polar(r.gatilho,t)==='Sim');l.sort((a,b)=>(b.grave?1:0)-(a.grave?1:0)||(a.fraco?1:0)-(b.fraco?1:0));return l
}
function abrir(estado,r,soSugerir){
  const id=r.id;if(estado.hipoteses.includes(id)||estado.descartadas.includes(id)||!cabe(r.so,estado.perfil))return
  if(r.so==='crianca'&&!ehCrianca(estado.perfil))return          // sem idade marcada, febre entra pelo roteiro do adulto
  const outras=estado.hipoteses.filter(h=>!PROTOCOLOS[h].fraco)
  if(r.fraco&&outras.length)return
  if(!r.fraco)for(const h of estado.hipoteses.filter(h=>PROTOCOLOS[h].fraco)){estado.hipoteses.splice(estado.hipoteses.indexOf(h),1);sugerir(estado,h)}
  if(!soSugerir&&estado.hipoteses.length<MAX_HIPOTESES){estado.hipoteses.push(id);estado.sugeridas=estado.sugeridas.filter(x=>x!==id)}
  else sugerir(estado,id)                                        // terceira queixa não se perde: vira sugestão
}
function sugerir(estado,id){if(!estado.sugeridas.includes(id)&&!estado.hipoteses.includes(id)&&!estado.descartadas.includes(id)&&cabe(PROTOCOLOS[id].so,estado.perfil))estado.sugeridas.push(id)}
function alternarHipotese(estado,id){
  const i=estado.hipoteses.indexOf(id)
  if(i>=0){estado.hipoteses.splice(i,1);estado.descartadas.push(id);return}
  estado.descartadas=estado.descartadas.filter(x=>x!==id);estado.sugeridas=estado.sugeridas.filter(x=>x!==id)
  if(estado.hipoteses.length>=MAX_HIPOTESES)sugerir(estado,estado.hipoteses.shift())
  estado.hipoteses.push(id)
}
// Trocar sexo ou idade no meio da consulta tira o que deixou de caber.
function ajustarPerfil(estado){
  const p=estado.perfil;if(!podeGestar(p))delete p.gestante
  if(ehCrianca(p))delete p.co2
  const tinhaFebre=estado.hipoteses.some(h=>h==='febread'||h==='febreinf')
  estado.hipoteses=estado.hipoteses.filter(h=>cabe(PROTOCOLOS[h].so,p)&&!(h==='febreinf'&&!ehCrianca(p)))
  estado.sugeridas=estado.sugeridas.filter(h=>cabe(PROTOCOLOS[h].so,p))
  if(tinhaFebre)abrir(estado,PROTOCOLOS[ehCrianca(p)?'febreinf':'febread'])
}
// O que foi OUVIDO pode ser corrigido pelo que se ouve depois. Sim e Não trocados: vale o mais recente, mas fica A CONFIRMAR.
function anotar(estado,id,r){
  const a=estado.respostas[id],sn=v=>v==='Sim'||v==='Não'
  if(a&&a.origem==='conversa'&&sn(a.v)&&sn(r.v)){
    if(a.v===r.v&&(a.extra||!r.extra))return false
    if(a.v!==r.v)r={...r,confirmar:true,conflito:true}
  }
  return gravar(estado,id,r)
}
// "Minha mãe teve infarto e eu estou com dor no peito": a segunda parte é do paciente.
const PARA_MIM=/(?:,\s*|\s+)(?:(?:e|mas)\s+)?(?=(?:eu|estou|t[ôo]|tenho|tive|sinto)\s)/i
function ouvir(estado,linha){
  return frases(linha).flatMap(f=>ouvirTrecho(estado,f))
}
function ouvirTrecho(estado,linha){
  // "Teve falta de ar? Não tem alergia?" pode trazer a resposta colada à
  // próxima pergunta. Só separamos quando a nova pergunta é sobre outro item.
  const colada=linha.match(/^(sim|não|nao)[, ]+(.+\?)$/i),pendente=estado.pendente
  if(colada&&pendente&&estado.linhas===pendente.linha&&PERGUNTA.test(limpa(colada[2]))){
    const nova=limpa(colada[2]).replace(/\?+$/,'')
    const ids=todas(estado).filter(q=>q.ask?.test(nova)).map(q=>q.id)
    const queixas=queixasDe(nova).map(r=>r.id)
    if((pendente.ids.length||pendente.queixas.length)&&(ids.length||queixas.length)&&
      !ids.some(id=>pendente.ids.includes(id))&&!queixas.some(id=>pendente.queixas.includes(id))){
      return [...ouvirTrecho(estado,colada[1]),...ouvirTrecho(estado,colada[2])]
    }
  }
  // Quando o ASR omite também a interrogação: "teve falta de ar não".
  const curta=linha.match(/^(.+?)\s+(sim|n[aã]o)[.!]?$/i)
  if(curta&&ehPergunta(curta[1])){
    if(/\b(?:e|ou)\b/.test(limpa(curta[1]).replace(/^e /,'')))return ouvirTrecho(estado,curta[1])
    return [...ouvirTrecho(estado,curta[1]),...ouvirTrecho(estado,curta[2])]
  }
  if(deTerceiro(limpa(linha),estado.perfil)&&!ehPergunta(linha)){const i=String(linha).split(PARA_MIM);if(i.length>1)return i.flatMap(x=>ouvir(estado,x))}
  const t=limpa(linha).replace(/[.!]+$/,'');if(!t)return[]
  estado.linhas++
  const marcadas=[]
  if(FRAGMENTO.test(t)){
    if(estado.pendente&&estado.linhas-estado.pendente.linha===1)estado.pendente.linha=estado.linhas
    return marcadas
  }
  if(ehPergunta(linha)){
    const s=t.replace(/\?+$/,'').trim(),ids=todas(estado).filter(q=>q.ask?.test(s)).map(q=>q.id)
    estado.pendente={ids,linha:estado.linhas,pergunta:linha,queixas:queixasDe(s).map(r=>r.id)};return marcadas
  }
  const pend=estado.pendente&&estado.linhas-estado.pendente.linha<=1?estado.pendente:null
  estado.pendente=null
  const terceiro=deTerceiro(t,estado.perfil)
  // 1) queixa abre hipótese; "Sim" a "está com diarreia?" também abre
  if(!terceiro){
    for(const r of queixasDe(t))abrir(estado,r)
    if(pend&&SIM.test(t)&&!INCERTO.test(t)&&!pend.ids.length)for(const id of pend.queixas)abrir(estado,PROTOCOLOS[id])
  }
  const pergs=todas(estado),frase=(pend?pend.pergunta+' → ':'')+linha.trim()
  // 2) resposta à pergunta que acabou de ser feita
  if(pend)for(const id of pend.ids){const q=pergs.find(x=>x.id===id);if(!q||(terceiro&&!q.familia))continue
    const r=valorDe({...q,multi:pend.ids.length>1},t,{resposta:true,original:linha})   // pergunta dupla: "sim" solto não marca nenhuma
    if(r&&anotar(estado,id,{...r,origem:'conversa',frase}))marcadas.push(id)}
  // 3) fala espontânea
  if(!terceiro)for(const q of pergs){const ja=estado.respostas[q.id];if(marcadas.includes(q.id)||(ja&&(ja.origem==='clique'||q.tipo!=='sn'||ESSENCIAIS.includes(q))))continue
    if(!(q.dito?.test(t)||q.nega?.test(t)))continue
    if(q.tipo==='tempo'&&/\b(tomo|uso|fumo|bebo|operei|sou|diagnostic\w+|tenho (pressao|diabetes|asma))\b/.test(t))continue
    const r=valorDe(q,t,{resposta:false,original:linha});if(r&&anotar(estado,q.id,{...r,origem:'conversa',frase:linha.trim()}))marcadas.push(q.id)}
  cruzar(estado);return marcadas
}
// Uma resposta pode apontar outra hipótese. Só SUGERE: quem inclui é o médico.
const CRUZA={deficit:'avc',dorpeito:'toracica',convulsao:'convulsao',sangdig:'hemdig',morte:'mental',incboca:'alergia',faltaar:'dispneia',gravida:'gestante',amarelo:'ictericia',palpita:'palpita',dortest:'testiculo'}
const sim=(e,...ids)=>ids.some(id=>e.respostas[id]?.v==='Sim')
function cruzar(estado){
  for(const[q,h]of Object.entries(CRUZA))if(sim(estado,q))sugerir(estado,h)
  if(sim(estado,'febre')&&sim(estado,'dorcorpo','dorolhos'))sugerir(estado,'dengue')
  if(estado.perfil.gestante==='sim')sugerir(estado,'gestante')
}
const abertas=estado=>perguntasDe(estado.hipoteses,estado).filter(q=>!estado.respostas[q.id]&&!estado.puladas.includes(q.id))
const emFoco=estado=>abertas(estado).slice(0,MAX_PERGUNTAS)
function ehAlarme(q,r){
  if(!q.alarme||!r)return false
  if(q.alarmeMin)return Number(r.v)>=q.alarmeMin
  return [].concat(q.alarmeSe||'Sim').includes(r.v)
}
const vital=(e,k)=>{const v=lerVital(k,e.vitais[k]);return v&&!v.erro?v:null}
const classe=(e,k)=>classificar(k,vital(e,k),e.perfil)
function alarmes(estado){
  const out=[...perguntasDe(estado.hipoteses,estado),...escutaDe(estado)].filter(q=>ehAlarme(q,estado.respostas[q.id])).map(q=>q.curta+': '+estado.respostas[q.id].v)
  for(const[k,l]of VITAIS){const c=classe(estado,k);if(c==='baixo'||c==='alto')out.push(l+' '+vital(estado,k).texto+' ('+c+')')}
  return out
}
// Combinações de dados que juntas pesam mais. Aprovadas em 25/12/2026: avisam, não concluem nem prescrevem.
function combinados(estado){
  const e=estado,p=e.perfil,out=[],T=vital(e,'t')?.n,pa=vital(e,'pa'),fc=vital(e,'fc')?.n,fr=vital(e,'fr')?.n,ped=ehCrianca(p)
  const febre=T>37.3||sim(e,'febre'),paBaixa=classe(e,'pa')==='baixo',satBaixa=classe(e,'sat')==='baixo',gest=p.gestante==='sim'||sim(e,'gravida')
  if(p.idade==='0-3m'&&febre)out.push('Febre em menor de 3 meses: grupo de alto risco')
  if((febre||T<=35)&&(paBaixa||satBaixa||sim(e,'sonolento')))out.push('Febre ou hipotermia com PA baixa, saturação baixa ou sonolência: pensar em sepse')
  if(febre&&ped){const lim=p.faixa==='lactente'?(/^(12|18)/.test(p.idade||'')?150:p.idade?160:null):/^[234]/.test(p.idade||'')?140:null;if(lim&&fc>=lim)out.push('Febre com FC alta para a idade: maior risco de infecção grave')
    if(p.idade&&p.idade!=='0-3m'&&p.idade!=='3-6m'&&fr>(p.faixa==='lactente'&&/^(6|9)/.test(p.idade)?50:40))out.push('Febre com FR alta para a idade: maior risco de infecção grave')}
  if(pa&&!ped&&!gest&&(pa.pas>=180||pa.pad>=110)&&sim(e,'dorpeito','faltaar','deficit','visao','sonolento','convulsao'))out.push('PA muito alta com sintoma de órgão-alvo: pensar em emergência hipertensiva')
  if(pa&&gest&&(pa.pas>=140||pa.pad>=90))out.push('Gestante com PA a partir de 140x90: pensar em pré-eclâmpsia')
  if(sim(e,'urtica','incboca')&&(sim(e,'faltaar','desmaio')||paBaixa||satBaixa))out.push('Pele ou mucosa com falta de ar, desmaio ou PA baixa: critério de anafilaxia')
  if(sim(e,'sangue')&&febre)out.push('Sangue, muco ou pus nas fezes com febre: rever critério de antibiótico e exame')
  if(sim(e,'quimio')&&febre)out.push('Febre após quimioterapia: pensar em neutropenia febril')
  if(sim(e,'rigidez')&&febre)out.push('Febre com rigidez: pensar em síndrome neuroléptica maligna ou meningite')
  const g=Number(e.respostas.glico?.v);if(g&&g<60)out.push('Glicemia '+g+': hipoglicemia');if(g>250&&sim(e,'vomito','dorabd','sonolento','faltaar'))out.push('Glicemia '+g+' com sintoma: pensar em cetoacidose ou estado hiperosmolar')
  return out
}
function antesDeLiberar(estado){
  const falta=q=>!estado.respostas[q.id]||estado.respostas[q.id].confirmar,abertasT=perguntasDe(estado.hipoteses,estado).filter(falta)
  return{essenciais:ESSENCIAIS.filter(q=>!q.opcional&&falta(q)).map(q=>q.curta),alarmes:abertasT.filter(q=>q.alarme).map(q=>q.curta),riscos:abertasT.filter(q=>!q.alarme&&q.risco).map(q=>q.curta),outras:abertasT.filter(q=>!q.alarme&&!q.risco).length,vitais:VITAIS.filter(([k])=>!vital(estado,k)).map(v=>v[1])}
}
const podeReterCO2=estado=>!ehCrianca(estado.perfil)&&(estado.dpoc===true||/\b(dpoc|enfisema|bronquite cronica)\b/.test(norm(Object.values(estado.respostas).map(r=>(r.extra||'')+' '+(r.frase||'')).join(' '))))
// ───── registro para Data/Audit e NEXA Core ─────
// Só acrescenta: valor trocado ou desfeito vira nova linha, a anterior fica. Nunca guarda a frase ouvida (texto da conversa).
const MAX_REGISTRO=1000
function retrato(e){
  const out={}
  for(const k of ['sexo','faixa','idade','gestante','co2'])if(e.perfil[k])out['perfil|'+k]={valor:e.perfil[k],origem:'physician_manual'}
  for(const [k] of VITAIS){const v=lerVital(k,e.vitais[k]);if(v&&!v.erro)out['vital|'+k]={valor:v.texto,classe:classificar(k,v,e.perfil)||null,origem:'physician_manual'}}
  for(const h of e.hipoteses)out['hipotese|'+h]={valor:'ativa',origem:null}
  for(const [id,r] of Object.entries(e.respostas))out['resposta|'+id]={valor:String(r.v).slice(0,200),extra:r.extra?String(r.extra).slice(0,200):null,origem:r.origem==='clique'?'physician_manual':'speech_recognized',confirmar:r.confirmar===true}
  for(const id of e.puladas)out['pulada|'+id]={valor:'pulada',origem:'physician_manual'}
  for(const q of emFoco(e))out['pergunta|'+q.id]={valor:'apresentada',origem:null}
  for(const t of combinados(e))out['aviso|'+t]={valor:'exibido',origem:null}
  return out
}
// origem: quem causou a mudança ('physician_manual' no toque, 'speech_recognized' na escuta).
function registrar(e,reg,at,origem){
  const atual=retrato(e),ultimo={};for(const x of reg)ultimo[x.tipo+'|'+x.ref]=x
  const poe=(k,v)=>{if(reg.length>=MAX_REGISTRO)return;const i=k.indexOf('|');reg.push({seq:reg.length+1,at,tipo:k.slice(0,i),ref:k.slice(i+1).slice(0,160),valor:v.valor,extra:v.extra??null,classe:v.classe??null,origem:v.origem||origem,confirmar:v.confirmar===true,revisa:ultimo[k]?ultimo[k].seq:null})}
  for(const [k,v] of Object.entries(atual)){const u=ultimo[k];if(!u||u.valor!==v.valor||u.extra!==(v.extra??null)||u.confirmar!==(v.confirmar===true)||u.classe!==(v.classe??null)||(k.startsWith('resposta')&&u.origem!==v.origem))
    if(!(u&&/^(pergunta|aviso)\|/.test(k)))poe(k,v)}                                  // pergunta e aviso: conta a primeira vez que apareceram
  for(const [k,u] of Object.entries(ultimo))if(!(k in atual)&&u.valor!==null&&!/^(pergunta|aviso)\|/.test(k))poe(k,{valor:null,origem})   // retirado ou desfeito
  return reg
}
const FORMATO='nexa.radar.guiado.v1'
// A frase ouvida é só da tela: sai de tudo o que é salvo ou recuperado.
const semFrase=r=>{if(!r||typeof r!=='object')return r;const {frase,...x}=r;return x}
const respostasSemFrase=o=>Object.fromEntries(Object.entries(o||{}).map(([k,r])=>[k,semFrase(r)]))
function guardar(e,reg){const {historico,pendente,respostas,...resto}=e;return JSON.parse(JSON.stringify({formato:FORMATO,roteiros:VERSAO,estado:{...resto,dpoc:podeReterCO2(e),respostas:respostasSemFrase(respostas),historico:historico.slice(-60).map(h=>({...h,antes:semFrase(h.antes)}))},registro:reg}))}
// Volta só o que este código conhece; formato estranho = começa vazio.
function retomar(s){
  if(!s||s.formato!==FORMATO||!s.estado||typeof s.estado!=='object')return null
  const b=novoEstado(),o=s.estado,ids=l=>(Array.isArray(l)?l:[]).filter(h=>Object.hasOwn(PROTOCOLOS,h)),sabe=id=>Object.hasOwn(BANCOQ,id)||ESSENCIAIS.some(q=>q.id===id)
  for(const k of ['sexo','faixa','idade','gestante','co2'])if(typeof o.perfil?.[k]==='string')b.perfil[k]=o.perfil[k]
  for(const [k] of VITAIS)if(typeof o.vitais?.[k]==='string')b.vitais[k]=o.vitais[k].slice(0,12)
  b.hipoteses=ids(o.hipoteses).slice(0,MAX_HIPOTESES);b.sugeridas=ids(o.sugeridas);b.descartadas=ids(o.descartadas)
  for(const [id,r] of Object.entries(o.respostas||{}))if(sabe(id)&&r&&typeof r.v==='string')b.respostas[id]=semFrase(r)
  b.puladas=(Array.isArray(o.puladas)?o.puladas:[]).filter(sabe);b.historico=(Array.isArray(o.historico)?o.historico:[]).filter(h=>h&&sabe(h.id)).map(h=>({...h,antes:semFrase(h.antes)}));b.dpoc=o.dpoc===true
  return{estado:b,registro:(Array.isArray(s.registro)?s.registro:[]).slice(0,MAX_REGISTRO)}
}
// Uma transcrição traz várias frases no mesmo turno: separa sem perder o "?".
const frases=t=>(String(t||'').match(/(?:[^.?!\n]|\.(?=\d))+[.?!]*/g)||[]).map(s=>s.trim()).filter(s=>/[a-zà-ú0-9]/i.test(s))
// Formas aceitas de tempo e hora, ancoradas: o que passar disso é texto livre.
const ehTempo=s=>{const t=norm(s).trim();return new RegExp('^(?:'+DUR.source+'|'+HORA.source+'|ontem|hoje|anteontem|agora)$').test(t)}
const textoConduta=estado=>estado.hipoteses.map(h=>PROTOCOLOS[h]).map(p=>({id:p.id,titulo:p.titulo,texto:p.conduta,fontes:(p.f||[]).map(k=>FONTES[k])}))
return{VERSAO,FORMATO,ehTempo,retrato,registrar,guardar,retomar,frases,textoConduta,norm,SEXOS,FAIXAS,VITAIS,IDADES,idadeDe,precisaIdade,ESSENCIAIS,todas,BANCO:BANCOQ,PROTOCOLOS,FONTES,MAX_PERGUNTAS,MAX_HIPOTESES,modeloExame,podeGestar,cabe,lerVital,classificar,textoVitais,perguntasDe,novoEstado,ouvir,gravar,desfazer,cruzar,alternarHipotese,ajustarPerfil,abertas,emFoco,ehAlarme,alarmes,combinados,antesDeLiberar,podeReterCO2}
})
