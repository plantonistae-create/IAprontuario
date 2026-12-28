/* NEXA modo consulta (decisão do proprietário, 27/12/2026).
 * O NEXA documenta e mostra roteiros e fontes. Não sugere hipótese, CID, conduta, destino nem prescrição.
 * 1) Barra, no próprio navegador, as chamadas de IA que sugerem (assistente, plano clínico, análise remota do Radar).
 * 2) Descarta hipótese, CID, orientação e pergunta escritas pela IA na estruturação: `limpar`.
 * 3) A avaliação só nasce do que o médico DISSE (`ouvirHipoteses`: regras locais, sem rede e sem OpenAI) ou escolheu.
 *    Deu certeza: a hipótese. "Acho", "acredito", "parece": interrogada. Não disse nada: só os sintomas da queixa (`ouvirSintomas`), nunca um diagnóstico.
 * 4) Frase de uso de IA (CFM 2.454/2026) para o fim do registro copiado.
 * Lógica pura exportada para teste; o que toca a página fica no fim. */
(root=>{
'use strict'
const VERSAO='modo-consulta/1.1'
const ativo=()=>root.NEXA_MODO_CONSULTA!==false
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()

// ───── diagnósticos que o médico pode dizer: [nome, CID-10, expressão sem acento, ficha do Radar] ─────
// Os específicos vêm antes dos gerais: o trecho já reconhecido não conta de novo.
const DIAG=[
 ['Pneumonia bacteriana','J15.9',/pneumonia bacteriana/],['Pneumonia viral','J12.9',/pneumonia viral/],['Pneumonia','J18.9',/pneumonia|broncopneumonia/],
 ['Gastroenterite aguda','A09',/gastr\w*enter\w+(?: aguda| viral| infecciosa)?|\bgeca\b|infeccao intestinal|diarreia aguda/,'geca'],
 ['IVAS','J06.9',/\bivas\b|infeccao (?:de|das) vias aereas(?: superiores)?|resfriado(?: comum)?|virose respiratoria/,'gripal'],
 ['Síndrome gripal','J11.1',/sindrome gripal|\bgripe\b|influenza/,'gripal'],['COVID-19','U07.1',/\bcovid\b(?:.?19)?/],['Virose','B34.9',/\bvirose\b|infeccao viral|quadro viral/],
 ['Amigdalite bacteriana','J03.9',/amigdalite(?: aguda| bacteriana| purulenta)?/,'garganta'],['Faringite aguda','J02.9',/faring\w+(?: aguda| viral)?|infeccao de garganta/,'garganta'],
 ['Rinossinusite','J01.9',/(?:rino)?.?sinusite(?: aguda| bacteriana)?/,'sinusite'],['Rinite alérgica','J30.4',/rinite(?: alergica)?/],['Otite média aguda','H66.9',/otite media(?: aguda)?/,'ouvido'],['Otite externa','H60.9',/otite externa/,'ouvido'],['Otite','H66.9',/\botite\b|infeccao (?:de|no) ouvido/,'ouvido'],
 ['Bronquiolite','J21.9',/bronquiolite/],['Bronquite aguda','J20.9',/bronquite(?: aguda)?/],['Crise de asma','J45.9',/(?:crise de |exacerbacao de |exacerbacao da )?\basma\b|broncoespasmo/,'dispneia'],['DPOC exacerbada','J44.1',/(?:exacerbacao (?:de|do) )?\bdpoc\b(?: exacerbad[oa]| descompensad[oa])?/,'dispneia'],
 ['Pielonefrite','N10',/pielonefrite/,'itu'],['ITU','N39.0',/\bitu\b|infeccao (?:urinaria|de urina|do trato urinario)|cistite/,'itu'],['Cólica renal','N23',/colica (?:renal|nefretica|de rim)|calculo renal|pedra no rim/,'colica'],
 ['Dengue','A90',/\bdengue\b/,'dengue'],['Migrânea','G43.9',/migranea|enxaqueca/,'cefaleia'],['Cefaleia tensional','G44.2',/cefaleia tensional|dor de cabeca tensional/,'cefaleia'],['Cefaleia','R51',/cefaleia/,'cefaleia'],
 ['Lombociatalgia','M54.4',/lombociatalgia|ciatalgia|dor (?:no )?ciatico/,'lombar'],['Lombalgia','M54.5',/lombalgia/,'lombar'],['Cervicalgia','M54.2',/cervicalgia|torcicolo/,'cervical'],
 ['Crise de gota','M10.9',/(?:crise de |artrite por )\bgota\b/,'articular'],['Entorse','T14.3',/entorse/,'membro'],['Fratura','T14.2',/fratura/,'membro'],['Contusão','T14.0',/contusao/,'membro'],['Trombose venosa profunda','I80.2',/trombose(?: venosa(?: profunda)?)?|\btvp\b/,'membro'],
 ['Apendicite aguda','K35.8',/apendicite(?: aguda)?/,'dorabd'],['Colecistite aguda','K81.0',/colecistite(?: aguda)?/,'dorabd'],['Cólica biliar','K80.2',/colica biliar|pedra na vesicula|colelitiase/,'dorabd'],['Pancreatite aguda','K85.9',/pancreatite(?: aguda)?/,'dorabd'],['Diverticulite','K57.9',/diverticulite/,'dorabd'],
 ['Gastrite','K29.7',/gastrite/,'azia'],['DRGE','K21.9',/\bdrge\b|refluxo(?: gastroesofagico)?/,'azia'],['Dispepsia','K30',/dispepsia/,'azia'],['Constipação','K59.0',/constipacao|prisao de ventre|intestino preso/,'constip'],['Doença hemorroidária','K64.9',/hemorroid\w+/,'hemdig'],
 ['Infarto agudo do miocárdio','I21.9',/infarto(?: agudo do miocardio)?|\biam\b/,'toracica'],['Síndrome coronariana aguda','I24.9',/sindrome coronariana(?: aguda)?|\bsca\b/,'toracica'],['Dor torácica musculoesquelética','R07.3',/dor (?:toracica )?(?:musculoesqueletica|muscular no peito)|costocondrite/,'toracica'],['Fibrilação atrial','I48.9',/fibrilacao atrial/,'palpita'],['Insuficiência cardíaca descompensada','I50.9',/insuficiencia cardiaca(?: descompensada)?/],
 ['Embolia pulmonar','I26.9',/embolia(?: pulmonar)?|\btep\b/],['AVC','I64',/\bavc\b|derrame cerebral/,'avc'],['HAS','I10',/hipertens\w+(?: arterial)?(?: descompensada)?|pressao alta|pico hipertensivo/,'pa'],
 ['Vertigem posicional','H81.1',/\bvppb\b|vertigem posicional/,'tontura'],['Labirintite','H83.0',/labirintite/,'tontura'],['Síncope','R55',/sincope/,'tontura'],
 ['Celulite','L03.9',/celulite/,'pele'],['Erisipela','A46',/erisipela/,'pele'],['Abscesso cutâneo','L02.9',/abscesso|furunculo/,'pele'],['Herpes zoster','B02.9',/zoster|cobreiro/,'lesaopele'],['Escabiose','B86',/escabiose|\bsarna\b/,'lesaopele'],['Dermatite de contato','L25.9',/dermatite(?: de contato)?/,'lesaopele'],['Micose','B36.9',/micose|\btinea\b/,'lesaopele'],
 ['Urticária','L50.9',/urticaria/,'alergia'],['Anafilaxia','T78.2',/anafilaxia|choque anafilatico/,'alergia'],['Reação alérgica','T78.4',/reacao alergica|quadro alergico/,'alergia'],
 ['Conjuntivite','H10.9',/conjuntivite/,'olho'],['Terçol','H00.0',/tercol|hordeolo/,'olho'],['Crise de ansiedade','F41.9',/(?:crise de |transtorno de )?ansiedade|crise de panico/,'mental'],['Depressão','F32.9',/\bdepressao\b/,'mental'],
 ['Hipoglicemia','E16.2',/hipoglicemia/,'glicemia'],['Diabetes descompensado','E14.9',/diabetes descompensad[oa]|cetoacidose/,'glicemia'],['Desidratação','E86',/desidratacao/],['Anemia','D64.9',/\banemia\b/],
 ['Vaginose ou candidíase','N76.0',/candidiase|vaginose|vulvovaginite/,'corrimento'],['Leptospirose','A27.9',/leptospirose/],['Meningite','G03.9',/meningite/],['Sepse','A41.9',/\bsepse\b/],['Abscesso dentário','K04.7',/abscesso (?:dentario|no dente)/,'dente'],['Epistaxe','R04.0',/epistaxe/,'epistaxe'],['TCE leve','S09.9',/\btce\b|traumatismo craniano/,'tce']
].map(([nome,cid,re,id])=>({nome,cid,id:id||null,re:new RegExp(re.source,'g')}))

// ───── a fala do médico ─────
// Só conta quando a frase tem jeito de conclusão de médico. Pergunta, relato do paciente, história antiga e fala de terceiros não contam.
const QUEM=/^(medic[oa]|profissional|doutora?|paciente|acompanhante|mae|pai|familiar)\s*:\s*/
const GATILHO=/^e (?:um|uma|so|mais)\b|\b(?:(?:isso|isto|quadro|caso|sintomas|aqui|voce|senhora?|ele|ela)\b.{0,24}\bparecem?|parecem? (?:muito |mesmo |mais |bastante )*(?:ser|com|uma?|que (?:e|seja))|(?:estou|to) (?:pensando|suspeitando)|(?:minha|a|principal) (?:principal )?(?:hipotese|suspeita|impressao)|diagnostico(?: e| de| seria| fica| provavel)|(?:voce|senhora?|ele|ela|paciente|crianca|bebe) (?:esta|ta) com|o que (?:voce|o senhor|a senhora|ele|ela) tem e|quadro (?:e |tipico |compativel |sugestivo |clinico )*(?:de|com)|compativel com|sugestivo de|(?:trata-se|se trata) de|(?:vou|vamos) tratar como|suspeito de|(?:pode|deve) ser|(?:isso|isto|aqui) (?:e|seria)|(?:descartar|afastar|excluir)|nao descarto|(?:acho|acredito|creio|imagino|penso|desconfio) (?:que |em |de )?(?:isso |isto |aqui |voce |ele |ela |o senhor |a senhora |o quadro |o caso )?(?:e|seja|esta com|ta com|tem|tenha|esteja com|uma?|numa?|se trat\w+)|certeza (?:de )?(?:que )?(?:isso |isto |voce |ele |ela |o senhor |a senhora )?(?:e|tem|esta com|ta com)|(?:provavel|provavelmente|aparentemente|tudo indica)|tem (?:cara|jeito) de)\b/
// "É amigdalite." no começo da frase, só com a fala atribuída ao médico: sem acento e sem dono, "e" pode ser qualquer coisa.
const AFIRMA=/^\s*(?:(?:ent[aã]o|bom|certo|olha|ok)[,.]?\s+)?é\s/i,AFIRMA_N=/^(?:(?:entao|bom|certo|olha|ok) )?e\b/
const DUVIDA=/\b(acho|acredito|creio|imagino|penso|pensando|desconfi\w+|parecem?|aparentemente|tudo indica|provavel|provavelmente|compativel|sugestivo|hipotese|impressao|deve ser|seria|tem (?:cara|jeito) de|pode ser|talvez|suspeit\w+|sera que|descartar|afastar|excluir|nao descarto|em duvida|possivel|possivelmente|nao tenho certeza)\b/
const ANTIGO=/\b(ja (?:tive|teve)|tive|tinha|historia de|historico de|antecedentes?|ano passado|quando (?:era|eu era)|na familia|(?:minha|meu|sua|seu) (?:mae|pai|irma\w*|av[oa]|marido|esposa|filh\w+|tia|tio|prim[oa]|vizinh\w+))\b/
const RELATO=/\b(doutora?|disse(?:ram)? que|falou que|falaram que|me falaram|eu acho que (?:estou|to|peguei)|(?:eu )?(?:estou|to) com|eu tenho|peguei)\b/
const NEGA=/\b(?:nao (?:e|esta|parece|tem (?:cara|jeito) de|(?:acho|acredito|creio) que (?:isso |voce |ele |ela )?(?:e|seja|tenha)|se trata de|deve ser)|sem sinais? de|descarto|descartad[oa]|afastad[oa]|excluid[oa])\b/
// "…, tá bom?" no fim não faz da frase uma pergunta.
const FECHO=/,?\s*(?:t[áa](?: bom| certo)?|certo|ok|viu|entendeu|n[ée]|beleza)\s*\?\s*$/i
// Sem saber quem falou, "né?" e "certo?" podem ser o paciente perguntando: continuam sendo pergunta.
const FECHO_SEM_DONO=/,?\s*(?:t[áa](?: bom)?|viu)\s*\?\s*$/i
const MEDICO=/^(medic[oa]|profissional|doutora?)$/
function partes(t){
 const out=[]
 for(const linha of String(t||'').split(/\n+/)){
  // O rótulo de quem falou pode vir no meio da linha: cada um abre um trecho novo.
  const cortes=[...linha.matchAll(/([A-Za-zÀ-ú]{2,14})\s*:\s*/g)].filter(m=>QUEM.test(norm(m[1])+':')),trechos=[]
  if(!cortes.length||cortes[0].index>0)trechos.push([linha.slice(0,cortes[0]?.index??linha.length),''])
  cortes.forEach((m,i)=>trechos.push([linha.slice(m.index+m[0].length,cortes[i+1]?.index??linha.length),norm(m[1])]))
  for(const [trecho,quem] of trechos)for(const f of trecho.match(/(?:[^.?!]|\.(?=\d))+[.?!]*/g)||[]){const x=f.trim().replace(quem?FECHO:FECHO_SEM_DONO,'');if(x)out.push({f:x,quem})}
 }
 return out
}
/** Hipóteses que o médico disse, na ordem em que apareceram: [{nome,cid,id,frase}]; "?" no nome quando houve dúvida. */
function ouvirHipoteses(texto){
 const l=[],tudo=partes(texto)
 // Quando a transcrição separa quem falou, só ela vale: a fala solta pode ser do paciente.
 const fala=tudo.some(x=>MEDICO.test(x.quem))?tudo.filter(x=>x.quem):tudo
 for(const {f,quem} of fala){
  if(/\?\s*$/.test(f)||/^(paciente|acompanhante|mae|pai|familiar)$/.test(quem))continue
  let t=norm(f).replace(/[.!]+$/,'')
  if(!quem&&RELATO.test(t))continue
  if(ANTIGO.test(t))continue
  // Cada oração por vez: "não é pneumonia, parece uma bronquite".
  let ligado=false,emDuvida=false
  const incerta=/nao tenho certeza|em duvida/.test(t)
  for(const o of t.split(/,|;| mas | porem /).map(x=>x.trim())){
   const nega=o.match(NEGA),g=o.match(GATILHO)||(quem&&AFIRMA.test(f)&&o.match(AFIRMA_N));if(g&&!nega){ligado=true;emDuvida=DUVIDA.test(o)}
   if(!nega&&!g&&!ligado)continue
   let resto=nega&&!/nao descarto/.test(o)?o.slice(nega.index):g?o.slice(g.index):o
   const sai=!!nega&&!/nao descarto/.test(o),achados=[]
   for(const d of DIAG){d.re.lastIndex=0;let m;while((m=d.re.exec(resto))){achados.push({d,i:m.index});resto=resto.slice(0,m.index)+' '.repeat(m[0].length)+resto.slice(m.index+m[0].length)}}
   achados.sort((a,b)=>a.i-b.i)
   const duvida=incerta||emDuvida||DUVIDA.test(o)||(achados.length>1&&/ ou /.test(o))
   for(const {d} of achados){
    const n=l.findIndex(x=>x.d===d)
    if(n>=0)l.splice(n,1)
    if(!sai)l.push({d,nome:d.nome+(duvida?'?':''),cid:d.cid,id:d.id,frase:f.slice(0,160),medico:!!quem})
   }
   if(sai)ligado=false
  }
 }
 return l.slice(0,6).map(({d,...x})=>x)
}

// ───── sintomas da queixa: usados só quando o médico não disse hipótese ─────
// Repete o que o paciente se queixou. O código é o do próprio sintoma; sem código de sintoma, fica vazio (diarreia, coriza): o NEXA não escolhe doença.
const SINT=[
 ['Cefaleia','R51',/cefaleia|dor(?:es)? (?:de|na) cabeca|cabeca (?:doendo|dolorida)/,'cefaleia'],['Odinofagia','R07.0',/odinofagia|dor (?:de|na) garganta|garganta (?:doendo|inflamada|irritada)/,'garganta'],
 ['Dor torácica','R07.4',/dor toracica|dor no (?:peito|torax)|peito doendo/,'toracica'],['Aperto no peito','R07.4',/(?:aperto|pressao) no peito|peito apertado/,'toracica'],['Epigastralgia','R10.1',/epigastralgia|dor (?:no|na boca do) estomago|dor epigastrica/,'azia'],['Dor abdominal','R10.4',/dor(?:es)? abdomina(?:l|is)|dor (?:de|na|no) (?:barriga|abdome|abdomen)|barriga doendo|colica abdominal/,'dorabd'],
 ['Lombalgia','M54.5',/lombalgia|dor lombar|dor (?:na lombar|nas costas)/,'lombar'],['Cervicalgia','M54.2',/cervicalgia|dor no pescoco/,'cervical'],['Otalgia','H92.0',/otalgia|dor (?:de|no) ouvido|ouvido doendo/,'ouvido'],['Dor ocular','H57.1',/dor ocular|dor no olho|olho doendo/,'olho'],['Odontalgia','K08.8',/odontalgia|dor (?:de|no) dente/,'dente'],
 ['Artralgia','M25.5',/artralgia|dor (?:articular|nas juntas|nas articulacoes|no joelho)/,'articular'],['Dor em membro','M79.6',/dor (?:em membro|(?:no|na) (?:braco|perna|pe|mao|tornozelo|ombro|punho))\b/,'membro'],['Mialgia','M79.1',/mialgia|dor(?:es)? (?:no corpo|muscular(?:es)?)|corpo (?:doendo|dolorido)/,'gripal'],
 ['Febre','R50.9',/\bfebre\b|\bfebril\b/,'febread'],['Tosse','R05',/\btosse\b|tossindo/,'gripal'],['Coriza','',/\bcoriza\b|nariz escorrendo/,'gripal'],['Congestão nasal','',/congestao nasal|obstrucao nasal|nariz entupido/,'gripal'],['Sintomas gripais','',/sintomas gripais|\b(?:resfriad|gripad)[oa]\b/,'gripal'],
 ['Dispneia','R06.0',/dispneia|falta de ar/,'dispneia'],['Diarreia','',/diarreia|intestino solto/,'geca'],['Náuseas e vômitos','R11',/nauseas? e vomitos?|vomit(?:o|os|ando)\b/,'vomitos'],['Náuseas','R11',/nauseas?\b|\benjoo\b|enjoad[oa]/,'vomitos'],['Pirose','R12',/pirose|\bazia\b|queimacao no estomago/,'azia'],['Constipação','K59.0',/constipacao|prisao de ventre|intestino preso/,'constip'],
 ['Disúria','R30.0',/disuria|(?:ardencia|ardor|dor|queimacao) (?:ao|para|pra) urinar/,'itu'],['Hematúria','R31',/hematuria|sangue na urina/,'itu'],['Tontura','R42',/tontura|\btonto\b|\btonta\b|vertigem/,'tontura'],['Síncope','R55',/sincope|desmaio|desmaiei/,'tontura'],['Palpitações','R00.2',/palpitac\w+|coracao (?:acelerado|disparado)/,'palpita'],
 ['Prurido','L29.9',/prurido|coceira/,'lesaopele'],['Lesões de pele','R21',/lesoes? (?:de|na) pele|manchas? (?:na pele|no corpo)|erupcao|exantema/,'lesaopele'],['Edema','R60.9',/\bedema\b|\binchaco\b/,null],['Epistaxe','R04.0',/epistaxe|sangramento nasal|sangue pelo nariz/,'epistaxe'],['Fadiga','R53',/fadiga|astenia|fraqueza|mal.?estar/,'malestar'],['Convulsão','R56.8',/convulsao/,'convulsao']
].map(([nome,cid,re,id])=>({nome,cid,id:id||null,re:new RegExp(re.source,'g')}))
const SEM=/\b(nega|negou|nego|nao|sem|nunca)\b/
/** Sintomas da queixa principal já documentada; sem nenhum ali, os que o paciente disse na consulta. No máximo quatro: [{nome,cid,id}]. */
function ouvirSintomas(queixa,texto=''){
 const acha=frases=>{
  const l=[]
  for(const f of frases)for(let o of norm(f).split(/[,;.]| mas | porem /)){
   if(SEM.test(o)||ANTIGO.test(o))continue
   const v=[]
   for(const d of SINT){d.re.lastIndex=0;let m;while((m=d.re.exec(o))){v.push({d,i:m.index});o=o.slice(0,m.index)+' '.repeat(m[0].length)+o.slice(m.index+m[0].length)}}
   for(const {d} of v.sort((a,b)=>a.i-b.i))if(!l.includes(d))l.push(d)
  }
  return l
 }
 let l=acha([String(queixa||'')])
 if(!l.length)l=acha(partes(texto).filter(x=>!MEDICO.test(x.quem)&&!/\?\s*$/.test(x.f)).map(x=>x.f))
 return l.slice(0,4).map(({nome,cid,id})=>({nome,cid,id}))
}

// ───── o que a IA escreveu sem o médico ter dito ─────
const SO_MEDICO=['hipotese_diagnostica','meta_cid','orientacoes_alta','sugestoes_perguntas','conduta']
/** Campos da estruturação sem hipótese, CID, conduta, orientação ou perguntas da IA. */
const limpar=campos=>{const o={...(campos||{})};if(ativo())for(const k of SO_MEDICO)if(k in o)o[k]='';return o}

const FRASE='Texto transcrito e organizado com apoio de inteligência artificial (NEXA), com ciência do paciente e revisão do médico.'
const FRASE_SEM='Paciente optou por atendimento sem uso de inteligência artificial.'
/** meta: processamento desta consulta. Sem IA usada, sem frase. */
const fraseIA=meta=>!ativo()||!meta?'':meta.sem_ia===true?FRASE_SEM:(meta.provider||meta.model||(Array.isArray(meta.stages)&&meta.stages.length))?FRASE:''

// ───── chamadas barradas ─────
const BARRADAS=/\/functions\/v1\/(clinical-assistant|clinical-plan|realtime-radar)(?:[/?#]|$)/
const barrada=url=>ativo()&&BARRADAS.test(String(url||''))
const api={VERSAO,ativo,ouvirHipoteses,ouvirSintomas,limpar,fraseIA,barrada,SINT:SINT.map(({nome,cid,id})=>({nome,cid,id})),DIAG:DIAG.map(({nome,cid,id})=>({nome,cid,id})),FRASE,FRASE_SEM}
if(typeof module==='object'&&module.exports){module.exports=api;return}
root.NexaModoConsulta=Object.freeze(api)
const original=root.fetch
if(typeof original==='function')root.fetch=function(entrada,opcoes){
 const url=typeof entrada==='string'?entrada:entrada?.url||String(entrada||'')
 if(barrada(url))return Promise.resolve(new Response(JSON.stringify({error:'Recurso desligado: o NEXA não sugere hipótese, conduta nem destino.'}),{status:403,headers:{'Content-Type':'application/json'}}))
 return original.call(this===undefined?root:this,entrada,opcoes)
}
if(ativo())root.document.documentElement.dataset.nexaModo='consulta'
})(typeof window!=='undefined'?window:globalThis)
