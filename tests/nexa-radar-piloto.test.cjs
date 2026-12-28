/* Radar piloto: casos sintéticos, sem rótulo de quem falou (como a transcrição ao vivo). */
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../nexa-radar-guiado-core.js')
const conversa=(linhas,perfil={})=>{const e=P.novoEstado();e.perfil=perfil;for(const l of linhas)P.ouvir(e,l);return e}
const v=(e,id)=>e.respostas[id]?.v
const ADULTO={sexo:'F',faixa:'adulto'}
test('banco: toda pergunta existe, tem fonte válida e é reconhecida só por ela mesma dentro do roteiro',()=>{
  const ids=Object.keys(P.PROTOCOLOS);assert.equal(ids.length,48)
  for(const r of Object.values(P.PROTOCOLOS)){
    assert.ok(r.f.length&&r.f.every(k=>P.FONTES[k]),r.id);assert.ok(r.perguntas.some(q=>q.alarme),r.id+' sem alarme')
    for(const q of r.perguntas){assert.ok(q.texto,r.id);const t=P.norm(q.texto).replace(/\?$/,'')
      assert.deepEqual([...P.ESSENCIAIS,...r.perguntas,...r.escuta].filter(x=>x.ask?.test(t)).map(x=>x.id),[q.id],r.id+'/'+q.id)
      if(q.depende)assert.ok(r.perguntas.some(x=>x.id===q.depende),q.id)}
  }
})
test('cada roteiro abre com uma queixa falada em linguagem comum',()=>{
  const casos={palpita:'Meu coração tá disparado.',hemdig:'Vomitei sangue hoje.',ictericia:'Tô com o olho amarelo.',azia:'Tenho muita azia.',vomitos:'Estou vomitando muito.',constip:'Tô com o intestino preso.',glicemia:'Minha glicemia tá alta.',corrimento:'Tô com um corrimento.',ist:'Apareceu uma ferida no pênis.',testiculo:'Dor no testículo.',articular:'Acho que é gota no pé.',cervical:'Acordei com torcicolo.',epistaxe:'Meu nariz não para, sangramento no nariz.',sinusite:'Tô com sinusite.',lesaopele:'Tô com uma coceira danada.',intox:'Ele tomou veneno.',peconhento:'Um escorpião me picou.',agitacao:'Ela está muito agitada.',exposicao:'A camisinha estourou.',febread:'Tô com febre.',gestante:'Estou grávida e com contração.',queimadura:'Queimei a mão no óleo.',dente:'Dor de dente forte.',avc:'A boca dele entortou.',toracica:'Dor no peito.',alergia:'Fiquei todo empolado.',convulsao:'Teve uma convulsão.',dispneia:'Tô com falta de ar.',tce:'Bati a cabeça.',cefaleia:'Dor de cabeça.',dengue:'Febre e dor no corpo.',gripal:'Tô gripado.',geca:'Diarreia desde ontem.',dorabd:'Dor na barriga.',lombar:'Travei as costas.',colica:'Tenho pedra no rim.',itu:'Arde pra urinar.',garganta:'Dor de garganta.',ouvido:'Dor de ouvido.',tontura:'Tô com tontura.',pa:'Minha pressão subiu.',membro:'Torci o pé.',pele:'Um furúnculo na perna.',olho:'Olho vermelho.',sangramento:'Sangramento vaginal.',mental:'Tenho crise de ansiedade.',malestar:'Passando mal.'}
  for(const[id,l]of Object.entries(casos))assert.deepEqual(conversa([l]).hipoteses,[id],l)
  assert.deepEqual(conversa(['Meu filho está com febre.'],{faixa:'crianca',sexo:'M'}).hipoteses,['febreinf'])
  assert.equal(Object.keys(casos).length+1,Object.keys(P.PROTOCOLOS).length)
})
test('GECA: respostas curtas da conversa são entendidas',()=>{
  const e=conversa(['Estou com diarreia desde ontem.','Tem sangue, muco ou pus nas fezes?','Não.','Teve febre?','Não, não tive.','Quantas vezes por dia está evacuando?','Umas seis vezes.','Está com dor na barriga?','Sim, um pouco.','Teve vômito?','Vomitei duas vezes.','Está conseguindo tomar líquido?','Sim.','Tem alergia a algum remédio?','Não.'])
  assert.ok(e.hipoteses.includes('geca'))
  for(const[id,x]of[['sangue','Não'],['febre','Não'],['evac','6'],['dorabd','Sim'],['vomito','Sim'],['liquido','Sim'],['alergia','Não'],['tempo','desde ontem']])assert.equal(v(e,id),x,id)
  assert.match(e.respostas.sangue.frase,/sangue.*→ Não/)
})
test('respiratório: esforço, catarro e temperatura falada',()=>{
  const e=conversa(['Tô com falta de ar e uma tosse.','Começou de repente?','Não, foi aos poucos.','Piora quando faz esforço?','Isso, quando subo escada.','A tosse é seca ou com catarro?','Com catarro amarelo.','Teve febre?','Tive, trinta e oito e meio.'])
  assert.deepEqual(e.hipoteses,['dispneia','gripal'])
  assert.equal(v(e,'subita'),'Não');assert.equal(v(e,'esforco'),'Sim');assert.equal(v(e,'tosse'),'Com catarro');assert.equal(e.respostas.tosse.extra,'amarelo');assert.equal(e.respostas.febre.extra,'38,5 °C')
})
test('não inventa: resposta incerta, sem pergunta ou pergunta sem resposta não marca',()=>{
  const e=conversa(['Estou com diarreia.','Tem sangue nas fezes?','Não sei dizer.','Teve febre?','Deixa eu ver o exame.','Sim.'])
  for(const id of['sangue','febre','dorabd'])assert.equal(v(e,id),undefined)
})
test('pergunta do médico não vira achado; negativa não abre hipótese; "sim" à queixa abre',()=>{
  const e=conversa(['Teve febre?','Você está com diarreia?','Não.','Sem tosse.']);assert.deepEqual(e.hipoteses,[]);assert.equal(v(e,'febre'),undefined)
  assert.deepEqual(conversa(['Você está com diarreia?','Sim.']).hipoteses,['geca'])
})
test('pergunta dupla: "sim" solto não marca nenhuma; resposta específica marca só a citada',()=>{
  const q=['Estou com diarreia.','Teve febre ou vômito?']
  let e=conversa([...q,'Sim.']);assert.equal(v(e,'febre'),undefined);assert.equal(v(e,'vomito'),undefined)
  e=conversa([...q,'Não.']);assert.equal(v(e,'febre'),'Não');assert.equal(v(e,'vomito'),'Não')
  e=conversa([...q,'Só vomitei.']);assert.equal(v(e,'vomito'),'Sim');assert.equal(v(e,'febre'),undefined)
})
test('negativa espontânea fica como negativa, inclusive no meio da frase e em lista',()=>{
  const e=conversa(['Estou com falta de ar.','Eu não tenho dor no peito nem febre, mas tenho tosse seca.'])
  assert.equal(v(e,'dorpeito'),'Não');assert.equal(v(e,'febre'),'Não');assert.equal(v(e,'tosse'),'Seca')
  assert.equal(v(conversa(['Estou com dor de cabeça que não melhora e tenho febre.']),'febre'),'Sim')
  assert.equal(v(conversa(['Levei uma pancada na cabeça.','Lembra de tudo que aconteceu?','Não lembro de nada.']),'amnesia'),'Não')
})
test('fala sobre outra pessoa não vale para o paciente',()=>{
  const e=conversa(['Estou com dor no peito.','Minha mãe teve infarto e falta de ar.'],ADULTO)
  assert.deepEqual(e.hipoteses,['toracica']);assert.equal(v(e,'faltaar'),undefined);assert.equal(v(e,'infarto'),undefined)
  assert.equal(v(conversa(['Estou com dor no peito.','Alguém da família teve infarto cedo?','Meu pai.'],ADULTO),'famdac'),'Sim');assert.equal(v(conversa(['Estou com dor no peito.','Alguém da família teve infarto cedo?','Sim, meu pai.'],ADULTO),'famdac'),'Sim')
  assert.deepEqual(conversa(['Meu filho está com diarreia.'],ADULTO).hipoteses,[]);assert.deepEqual(conversa(['Meu filho está com diarreia.'],{faixa:'crianca'}).hipoteses,['geca'])
})
test('duas hipóteses ativas; a terceira vira sugestão, não se perde',()=>{
  const e=conversa(['Estou com diarreia.','Também dor de garganta.','E dor no peito.']);assert.deepEqual(e.hipoteses,['geca','garganta']);assert.ok(e.sugeridas.includes('toracica'))
  P.alternarHipotese(e,'toracica');assert.deepEqual(e.hipoteses,['garganta','toracica']);assert.ok(e.sugeridas.includes('geca'))
  P.alternarHipotese(e,'garganta');P.ouvir(e,'Dor de garganta.');assert.ok(!e.hipoteses.includes('garganta')&&!e.sugeridas.includes('garganta'),'descartada pelo médico não volta')
})
test('resposta aponta outra hipótese só como sugestão',()=>{
  const e=conversa(['Estou com tontura.']);P.gravar(e,'deficit',{v:'Sim',origem:'clique'});P.cruzar(e);assert.deepEqual(e.hipoteses,['tontura']);assert.ok(e.sugeridas.includes('avc'))
})
test('até cinco perguntas em foco; respondida sai, pulada sai, a próxima entra; repetida aparece uma vez',()=>{
  const e=conversa(['Estou com diarreia e com tosse.']);assert.equal(P.emFoco(e).length,5);const ids=P.abertas(e).map(q=>q.id);assert.equal(new Set(ids).size,ids.length)
  P.gravar(e,ids[0],{v:'Não',origem:'clique'});e.puladas.push(ids[1]);const f=P.emFoco(e).map(q=>q.id);assert.ok(!f.includes(ids[0])&&!f.includes(ids[1]));assert.equal(f.length,5)
})
test('perguntas seguem o perfil e a resposta anterior',()=>{
  const tem=(e,id)=>P.abertas(e).some(q=>q.id===id)
  assert.ok(!tem(conversa(['Dor na barriga.'],{sexo:'M',faixa:'adulto'}),'gravida'));assert.ok(tem(conversa(['Dor na barriga.'],ADULTO),'gravida'));assert.ok(tem(conversa(['Dor na barriga.']),'gravida'),'perfil vazio continua perguntando')
  const e=conversa(['Tenho crise de ansiedade.']);assert.ok(!tem(e,'plano'));P.gravar(e,'morte',{v:'Sim',origem:'clique'});assert.ok(tem(e,'plano'))
  const f=conversa(['Estou com febre.']);assert.deepEqual(f.hipoteses,['febread']);f.perfil={faixa:'lactente',idade:'0-3m'};P.ajustarPerfil(f);assert.deepEqual(f.hipoteses,['febreinf'])
})
test('clique do médico prevalece sobre a escuta e pode ser desfeito',()=>{
  const e=conversa(['Estou com diarreia.']);P.gravar(e,'febre',{v:'Não',origem:'clique'});P.ouvir(e,'Tive febre.');assert.equal(v(e,'febre'),'Não');P.desfazer(e,'febre');assert.equal(v(e,'febre'),undefined)
})
test('nome solto depois da pergunta fica a confirmar; comentário do médico não é captado',()=>{
  const e=conversa(['Usa algum remédio todo dia?','Losartana.']);assert.equal(e.respostas.medic.extra,'Losartana');assert.equal(e.respostas.medic.confirmar,true);assert.ok(P.antesDeLiberar(e).essenciais.includes('Medicações'))
  assert.equal(conversa(['Usa algum remédio todo dia?','Vou examinar.']).respostas.medic,undefined)
})
test('dor: palavra e nota ficam separadas, sem conversão',()=>{
  const q=['Estou com dor nas costas.','A dor é fraca, moderada ou forte?'];assert.equal(v(conversa([...q,'Sete.']),'intens'),'7/10')
  let e=conversa([...q,'Forte.']);assert.equal(v(e,'intens'),'Forte');assert.equal(e.respostas.intens.extra,undefined)
  e=conversa([...q,'Forte, 8 de 10.']);assert.equal(v(e,'intens'),'Forte');assert.equal(e.respostas.intens.extra,'8/10')
})
test('tempo: remédio antigo não vira tempo de doença; hora é aceita',()=>{
  assert.equal(v(conversa(['Estou com tosse.','Tomo losartana há 10 anos.']),'tempo'),undefined)
  assert.equal(v(conversa(['A boca dele entortou.','Que horas foi visto bem pela última vez?','Umas 7 horas da manhã.']),'vistobem'),'umas 7 horas da manha')
})
const c=(k,x,perfil)=>P.classificar(k,P.lerVital(k,x),perfil)
test('vitais do adulto: limites de cada faixa',()=>{
  const a={faixa:'adulto',sexo:'F'}
  for(const[k,x,r]of[['fc','40','baixo'],['fc','50','limitrofe'],['fc','90','normal'],['fc','110','limitrofe'],['fc','111','alto'],['fr','8','baixo'],['fr','12','normal'],['fr','20','normal'],['fr','21','alto'],['sat','93','baixo'],['sat','95','limitrofe'],['sat','96','normal'],['t','35','baixo'],['t','37,3','normal'],['t','38','limitrofe'],['t','38,1','alto'],['pa','90x60','baixo'],['pa','12x8','normal'],['pa','14x9','limitrofe'],['pa','180x100','alto'],['pa','150x110','alto']])assert.equal(c(k,x,a),r,k+' '+x)
  assert.equal(c('sat','89',{...a,co2:'sim'}),'normal');assert.equal(c('sat','89',a),'baixo');assert.equal(c('pa','140x85',{...a,gestante:'sim'}),'alto');assert.equal(c('sat','92',{}),'','sem perfil não classifica')
  assert.ok(P.lerVital('sat','920').erro);assert.equal(P.textoVitais({pa:'12x8',sat:'92',fc:''}),'PA 120x80 mmHg, Sat 92%')
})
test('vitais da criança mudam com a idade',()=>{
  const k=(kk,x,faixa,idade)=>c(kk,x,{faixa,idade})
  assert.equal(k('fc','150','lactente','3-6m'),'normal');assert.equal(k('fc','140','lactente','12-18m'),'normal');assert.equal(k('fc','141','lactente','12-18m'),'alto');assert.equal(k('fc','102','lactente','12-18m'),'baixo');assert.equal(k('fr','28','crianca','4-6a'),'alto');assert.equal(k('fc','100','adolescente','12-15a'),'limitrofe');assert.equal(k('fc','150','crianca','4-6a'),'alto');assert.equal(k('fc','130','lactente'),'','sem idade não classifica')
  assert.equal(k('fr','45','lactente','0-3m'),'normal');assert.equal(k('fr','45','crianca','4-6a'),'alto');assert.equal(k('sat','91','lactente','3-6m'),'baixo')
  assert.equal(k('pa','65x40','lactente','3-6m'),'baixo');assert.equal(k('pa','75x40','crianca','4-6a'),'baixo');assert.equal(k('pa','100x60','crianca','4-6a'),'','sem percentil');assert.equal(k('pa','142x80','crianca','8-12a'),'alto')
  for(const f of Object.values(P.IDADES))for(const x of f)for(const l of[x[2],x[3]])assert.deepEqual([...l].sort((a,b)=>a-b),l,x[0])
})
test('avisos combinados aparecem só com os dados juntos',()=>{
  const e=conversa(['Estou com tosse.'],{sexo:'M',faixa:'adulto'});e.vitais={t:'38,5'};assert.deepEqual(P.combinados(e),[]);e.vitais.pa='85x50';assert.match(P.combinados(e).join(),/sepse/)
  const n=P.novoEstado();n.perfil={faixa:'lactente',idade:'0-3m'};n.vitais={t:'37,8'};assert.match(P.combinados(n).join(),/3 meses/)
  const g=P.novoEstado();g.perfil={...ADULTO,gestante:'sim'};g.vitais={pa:'14x9'};assert.match(P.combinados(g).join(),/pré-eclâmpsia/)
  const h=conversa(['Estou com dor no peito.'],ADULTO);h.vitais={pa:'19x11'};P.gravar(h,'faltaar',{v:'Sim',origem:'clique'});assert.match(P.combinados(h).join(),/emergência hipertensiva/)
})
test('antes de liberar: separa alarmes; alarme positivo aparece; conduta proposta fica num canto, com fonte, e nunca vai para o prontuário',()=>{
  const e=conversa(['Estou com diarreia.']);const a=P.antesDeLiberar(e);assert.ok(a.alarmes.includes('Sangue, muco ou pus nas fezes'));assert.ok(a.vitais.includes('Sat'))
  P.gravar(e,'sangue',{v:'Sim',origem:'clique'});P.gravar(e,'liquido',{v:'Não',origem:'clique'});const al=P.alarmes(e).join();assert.match(al,/Sangue/);assert.match(al,/beber: Não/)
  const c=P.textoConduta(e);assert.equal(c.length,1);assert.ok(c[0].texto&&c[0].fontes.length&&c[0].fontes.every(f=>/^https:/.test(f[1])))
  const tela=require('node:fs').readFileSync(require('node:path').join(__dirname,'../nexa-radar-guiado.js'),'utf8');assert.deepEqual([...new Set(tela.match(/\$\('nexa[A-Z]\w*'\)/g))].sort(),["$('nexaR3')","$('nexaRG')","$('nexaRGStyle')","$('nexaRGTroca')","$('nexaVitalSigns')"],'único campo do prontuário tocado: sinais vitais digitados');assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(tela))
})
test('expressões que enganam: pé da barriga não é pé; peito do pé não é tórax',()=>{
  assert.deepEqual(conversa(['Dor no pé da barriga e um corrimento amarelo.']).hipoteses.sort(),['corrimento','dorabd']);assert.deepEqual(conversa(['Estou com dor no peito do pé.']).hipoteses,['membro'])
})
test('roteiros aprovados em 25/12/2026 ficam como o médico deixou, na tela e na ordem',()=>{
  const A={avc:'vistobem deficit subita anticoag dorcabeca convulsao avcrec sangrec testa visao',toracica:'tipodor irradia faltaar subita tempo pleur esforco intens suor desmaio infarto fuma famdac imob',alergia:'faltaar incboca urtica tempo gatilho anafprev dorabd desmaio vomito',convulsao:'duracao primeira febre trauma sonolento lingua deficit parouanti alcool sono remnovo diabetes gravida',dispneia:'subita tempo dorpeito repouso febre chiado esforco tosse hemoptise perna deitar imob asmagrave fuma cardiaco',tce:'perdacons vomito amnesia sonolento convulsao altura dorcabeca anticoag deficit alcool tempo',cefaleia:'subita tempo intens piorvida padrao visao vomito luz trauma febre deficit nuca valsalva cancer imuno gravida analgesico',febreinf:'tempo sonolento liquido semfebre faltaar urina vomito tosse convulsao manchas vacina',dengue:'febre tempo dorolhos dorcorpo manchas dorabd vomito tontlev sangramento sonolento urina gravida liquido',gripal:'faltaar febre tempo tosse dorcorpo coriza dorpeito sonolento liquido imuno gravida tbsem hemoptise suornot peso',geca:'tempo febre evac sangue vomito dorabd liquido urina sonolento imuno',dorabd:'localabd subita tempo intens vomito febre gases operado gravida sangdig alcool desmaio ardencia imuno'}
  assert.ok(Object.values(P.PROTOCOLOS).every(r=>r.aprovado==='2026-12-25'))
  for(const[id,l]of Object.entries(A))assert.equal(P.PROTOCOLOS[id].perguntas.map(q=>q.id).join(' '),l,id)
  const e=P.novoEstado();P.alternarHipotese(e,'geca');assert.deepEqual(P.emFoco(e).map(q=>q.id),['tempo','febre','evac','sangue','vomito'])
})
test('pergunta tirada que alimenta aviso: nunca é perguntada, mas vale se for dita',()=>{
  const b=conversa(['Meu bebê está com febre.'],{sexo:'M',faixa:'lactente',idade:'0-3m'});assert.deepEqual(b.hipoteses,['febreinf']);assert.match(P.combinados(b).join(),/3 meses/);assert.ok(!P.abertas(b).some(q=>q.id==='febre'))
  assert.ok(!P.antesDeLiberar(b).alarmes.includes('Febre'))
  const a=conversa(['Fiquei todo empolado.']);assert.deepEqual(P.abertas(a).slice(-2).map(q=>q.id),['desmaio','vomito'],'devolvidas ficam no fim')
  P.gravar(a,'urtica',{v:'Sim',origem:'clique'});P.ouvir(a,'Eu desmaiei em casa.');assert.match(P.combinados(a).join(),/anafilaxia/);assert.match(P.alarmes(a).join(),/Desmaio/)
})

test('AVC: trombólise até 4h30, janela estendida só com imagem; 6 h é da trombectomia',()=>{
  const t=P.PROTOCOLOS.avc.conduta;assert.match(t,/Trombólise venosa até 4h30/);assert.match(t,/De 4h30 a 9 h.*só com imagem/);assert.match(t,/Trombectomia[^.]*até 6 h/)
})
test('frases: separa o turno da transcrição sem perder a pergunta nem o decimal',()=>{
  assert.deepEqual(P.frases('Tem febre? Não. Deu 38.5 ontem.\nSim'),['Tem febre?','Não.','Deu 38.5 ontem.','Sim']);assert.deepEqual(P.frases(''),[])
  assert.deepEqual(P.frases('Teve falta de ar?Não.Tem alergia?'),['Teve falta de ar?','Não.','Tem alergia?'])
})
test('retomar: formato estranho começa vazio; ids desconhecidos são ignorados',()=>{
  assert.equal(P.retomar({formato:'x'}),null);assert.equal(P.retomar(null),null)
  const r=P.retomar({formato:P.FORMATO,estado:{hipoteses:['geca','constructor'],respostas:{toString:{v:'Sim'},febre:{v:'Sim'}},vitais:{fc:7}}});assert.deepEqual(r.estado.hipoteses,['geca']);assert.deepEqual(Object.keys(r.estado.respostas),['febre'])
})

test('áudio sintético: contradição ouvida fica com a última fala e a confirmar; clique resolve',()=>{
  const a=conversa(['Estou com falta de ar e tosse faz três dias.','e vi febre.','Não tive febre.'],ADULTO).respostas.febre;assert.equal(a.v,'Não');assert.equal(a.confirmar,true)
  const e=conversa(['Tô com diarreia desde anteontem.','Sem vômito.','Vomitei uma vez só.'],ADULTO);assert.equal(v(e,'vomito'),'Sim');assert.equal(e.respostas.vomito.conflito,true)
  P.gravar(e,'vomito',{v:'Sim',origem:'clique'});P.ouvir(e,'Sem vômito.');assert.equal(e.respostas.vomito.origem,'clique');assert.ok(!e.respostas.vomito.confirmar)
  const r=conversa(['Estou com diarreia.','Tive febre.','Tive febre sim.']);assert.ok(!r.respostas.febre.confirmar,'repetir não é contradição')
})
test('áudio sintético: familiar e paciente na mesma frase',()=>{
  const e=conversa(['Minha mãe teve infarto e eu estou com dor no peito há duas horas.'],{sexo:'M',faixa:'adulto'});assert.deepEqual(e.hipoteses,['toracica']);assert.match(v(e,'tempo'),/duas horas/);assert.equal(v(e,'infarto'),undefined)
  assert.deepEqual(conversa(['Meu marido está com diarreia e tem febre.'],ADULTO).hipoteses,[])
})

// Exercita ouvir diretamente, inclusive o turno inteiro que pode chegar do ASR.
function emFormatos(roteiro,linhas,verificar,juncao=' '){
  for(const entradas of [linhas,[linhas.join(juncao)]]){
    const e=P.novoEstado();e.perfil=ADULTO
    if(roteiro)P.alternarHipotese(e,roteiro)
    for(const l of entradas)P.ouvir(e,l)
    verificar(e,entradas.join(' | '))
  }
}
test('escuta: duas perguntas e respectivas respostas no mesmo turno, sem falso alarme',()=>{
  emFormatos('gripal',['Teve falta de ar?','Não.','Tem alergia a algum remédio?','Amoxicilina.'],e=>{
    assert.equal(v(e,'faltaar'),'Não');assert.equal(e.respostas.faltaar.confirmar,undefined)
    assert.equal(v(e,'alergia'),'Sim');assert.equal(e.respostas.alergia.extra,'Amoxicilina');assert.equal(e.respostas.alergia.confirmar,true)
    assert.ok(!e.historico.some(h=>h.id==='faltaar'&&h.antes?.v==='Sim'))
    assert.ok(!P.alarmes(e).some(a=>a.includes('Falta de ar')))
  })
  emFormatos('gripal',['teve falta de ar?','não tem alergia?'],e=>{
    assert.equal(v(e,'faltaar'),'Não');assert.equal(v(e,'alergia'),undefined);assert.deepEqual(e.pendente.ids,['alergia'])
  })
  emFormatos('cefaleia',['E tem vontade de vomitar?','Vomitou?','Não.','Tem alguma alteração visual?','Não.'],e=>{
    assert.equal(v(e,'vomito'),'Não');assert.equal(v(e,'visao'),'Não')
    for(const id of ['vomito','visao'])assert.equal(e.respostas[id].confirmar,undefined)
  })
  emFormatos('gripal',['Teve falta de ar?','Tem febre?','Não.'],e=>{
    assert.equal(v(e,'faltaar'),undefined);assert.equal(v(e,'febre'),'Não')
  },'')
})
test('escuta: início, nota de dor e visão em perguntas coloquiais',()=>{
  emFormatos('cefaleia',['Começou quando?','Três dias.','Agora tá doendo de zero a dez, está quanto?','Agora oito.','Tem alguma alteração visual?','Não.'],e=>{
    assert.equal(v(e,'tempo'),'tres dias');assert.equal(v(e,'intens'),'8/10');assert.equal(e.respostas.intens.extra,undefined);assert.equal(v(e,'visao'),'Não')
  })
  for(const [fala,nota] of [['Agora 8.','8/10'],['Tá em oito.','8/10'],['Um oito.','8/10'],['8/10.','8/10'],['Zero.','0/10'],['Dez.','10/10']])
    emFormatos('cefaleia',['De zero até dez, quanto dói? ',fala],e=>assert.equal(v(e,'intens'),nota,fala))
  for(const fala of ['Agora oito dias.','Oito ou nove.','Onze.','12.','8,5 de dez.','De zero a dez?'])
    emFormatos('cefaleia',['De zero a dez, quanto dói?',fala],e=>assert.equal(v(e,'intens'),undefined,fala))
})
test('escuta: distingue remédio de uso contínuo de tratamento recente',()=>{
  for(const q of ['E tá tomando algum remédio todos os dias?','Faz uso contínuo de algum medicamento?','Toma algum medicamento regularmente?','Faz uso de alguma medicação?','Quais medicamentos você toma?'])
    emFormatos(null,[q,'Não.'],e=>assert.equal(v(e,'medic'),'Não',q))
  for(const q of ['chegou a tomar algum remédio nos últimos dias?','Tomou algum remédio ontem?','Tá tomando algum remédio pra gripe?','Toma algum remédio pra dor?','Tem alergia a algum medicamento de uso contínuo?'])
    for(const r of ['Não.','Sim.','Amoxicilina.'])
      emFormatos('cefaleia',[q,r],e=>assert.equal(v(e,'medic'),undefined,q+' '+r))
  emFormatos(null,['Usa algum remédio todo dia?','Simvastatina.'],e=>{
    assert.equal(e.respostas.medic.extra,'Simvastatina');assert.equal(e.respostas.medic.confirmar,true)
  })
})
test('escuta: coriza, fragmentos e alternativas de tosse',()=>{
  emFormatos('gripal',['Nariz escorrendo?','Tô.'],e=>assert.equal(v(e,'coriza'),'Sim'))
  for(const fragmento of ['E tá','Hum','Tá certo','deixa eu ver']){
    emFormatos('gripal',['Tem alergia a algum remédio?',fragmento],e=>{
      assert.equal(v(e,'alergia'),undefined);assert.deepEqual(e.pendente.ids,['alergia'])
    })
    emFormatos('gripal',['Tem alergia a algum remédio?',fragmento+'.','Amoxicilina.'],e=>{
      assert.equal(v(e,'alergia'),'Sim');assert.equal(e.respostas.alergia.extra,'Amoxicilina');assert.equal(e.respostas.alergia.confirmar,true)
    })
  }
  emFormatos('gripal',['Tem alergia a algum remédio?','E tá.','Hum.','Tá certo.','deixa eu ver.','Amoxicilina.'],e=>assert.equal(e.respostas.alergia.extra,'Amoxicilina'))
  for(const q of ['Seca ou com catarro?','Seca ou com catarro.'])
    emFormatos('gripal',['Tem alergia a algum remédio?',q],e=>{
      assert.equal(v(e,'alergia'),undefined);assert.equal(v(e,'tosse'),undefined);assert.deepEqual(e.pendente.ids,['tosse'])
    })
  emFormatos('gripal',['Tem alergia a algum remédio?','Seca ou com catarro?','Seca.'],e=>{
    assert.equal(v(e,'alergia'),undefined);assert.equal(v(e,'tosse'),'Seca')
  })
})
test('escuta: perguntas sem interrogação ainda precisam de resposta',()=>{
  emFormatos('gripal',['teve falta de ar','não'],e=>assert.equal(v(e,'faltaar'),'Não'),'\n')
  emFormatos('gripal',['teve falta de ar','não'],e=>assert.equal(v(e,'faltaar'),'Não'))
  emFormatos('gripal',['teve falta de ar'],e=>assert.equal(v(e,'faltaar'),undefined))
  emFormatos('gripal',['tem febre','não'],e=>assert.equal(v(e,'febre'),'Não'),'\n')
  emFormatos('cefaleia',['começou quando','três dias'],e=>assert.equal(v(e,'tempo'),'tres dias'),'\n')
  emFormatos('gripal',['seca ou com catarro','seca'],e=>assert.equal(v(e,'tosse'),'Seca'),'\n')
})
test('escuta: outras formas comuns de perguntar durante a anamnese',()=>{
  for(const [roteiro,q,r,id,esperado] of [
    ['geca','Quando foi que começou?','Ontem.','tempo','ontem'],
    ['geca','Quanto tempo tem isso?','Foi ontem.','tempo','ontem'],
    ['geca','Faz quantos dias?','Dois dias.','tempo','dois dias'],
    ['geca','Ficou febril?','Não.','febre','Não'],
    ['geca','Teve febre?','Febre não.','febre','Não'],
    ['geca','Chegou a vomitar?','Não cheguei a vomitar.','vomito','Não'],
    ['geca','Quantas vezes fez cocô hoje?','Quatro vezes.','evac','4'],
    ['geca','Foi ao banheiro quantas vezes hoje?','Seis vezes.','evac','6'],
    ['geca','Tem alguma doença de base?','Pressão alta.','comorb','Sim'],
    ['geca','É alérgica a algum remédio?','Não.','alergia','Não'],
    ['geca','Tem alergia?','Alergia não.','alergia','Não'],
    ['dorabd','Já passou por alguma cirurgia?','Não.','antec','Não'],
    ['dorabd','Fez cirurgia abdominal?','Não.','operado','Não']
  ])emFormatos(roteiro,[q,r],e=>assert.equal(v(e,id),esperado,q))
  emFormatos(null,['Tá com intestino solto?','Sim.'],e=>assert.deepEqual(e.hipoteses,['geca']))
  emFormatos(null,['Tá com intestino solto?','Não.'],e=>assert.deepEqual(e.hipoteses,[]))
})
test('escuta: pergunta, hesitação, tratamento e vontade de vomitar não viram achados',()=>{
  for(const [roteiro,linhas,id] of [
    ['cefaleia',['E tem vontade de vomitar?','Sim.'],'vomito'],
    ['cefaleia',['Vomitou?','Tive só vontade de vomitar.'],'vomito'],
    ['cefaleia',['Vomitou?','Quase vomitei.'],'vomito'],
    ['cefaleia',['Teve febre?','Não teve febre?'],'febre'],
    ['geca',['Quantas vezes por dia tomou remédio?','Três vezes.'],'evac'],
    ['geca',['Quantas vezes vomitou hoje?','Duas vezes.'],'evac'],
    ['gripal',['Há quanto tempo toma remédio?','Três dias.'],'tempo'],
    ['gripal',['Começou quando?','Tomo losartana há três dias.'],'tempo'],
    ['gripal',['Tem alergia a algum remédio?','Tô com tosse.'],'alergia'],
    ['gripal',['Tem alergia a algum remédio?','Não sei.'],'alergia'],
    ['gripal',['Tem alergia a algum remédio?','Sei lá.'],'alergia'],
    ['gripal',['Tem alergia a algum remédio?','Não entendi.'],'alergia'],
    ['gripal',['Tem alergia a algum remédio?','Não uso nenhum remédio.'],'alergia'],
    ['gripal',['Tem alergia a algum remédio?','Minha mãe tem alergia a dipirona.'],'alergia'],
    ['gripal',['Teve falta de ar?','Não tem falta de ar?'],'faltaar']
  ])emFormatos(roteiro,linhas,e=>assert.equal(v(e,id),undefined,linhas.join(' ')))
})
test('escuta em turno inteiro preserva negação, fala de terceiros, correção e clique',()=>{
  emFormatos('gripal',['Teve falta de ar?','Não.','Minha mãe tem falta de ar.','Eu tive falta de ar.'],e=>{
    assert.equal(v(e,'faltaar'),'Sim');assert.equal(e.respostas.faltaar.confirmar,true);assert.equal(e.respostas.faltaar.conflito,true)
    assert.equal(e.historico.find(h=>h.id==='faltaar'&&h.antes)?.antes.v,'Não')
    P.gravar(e,'faltaar',{v:'Não',origem:'clique'});P.ouvir(e,'Teve falta de ar? Sim.')
    assert.equal(v(e,'faltaar'),'Não');assert.equal(e.respostas.faltaar.origem,'clique')
  })
  emFormatos('gripal',['Não tenho falta de ar, mas tenho febre.','Minha mãe está com falta de ar.'],e=>{
    assert.equal(v(e,'faltaar'),'Não');assert.equal(v(e,'febre'),'Sim')
  })
  emFormatos(null,['Febre não.'],e=>assert.deepEqual(e.hipoteses,[]))
  emFormatos('gripal',['Não consigo respirar não.'],e=>assert.equal(v(e,'faltaar'),'Sim'))
})
test('escuta: nota, origem, confirmação e histórico entram no registro e na recuperação',()=>{
  const e=P.novoEstado(),log=[],at='2026-12-25T12:00:00.000Z'
  P.alternarHipotese(e,'cefaleia')
  P.ouvir(e,'Começou quando? Três dias. De zero a dez, quanto dói? Agora oito. Tem alergia? Amoxicilina. Vomitou? Não.')
  P.registrar(e,log,at,'speech_recognized')
  P.ouvir(e,'Vomitou? Sim.')
  P.registrar(e,log,at,'speech_recognized')
  const notas=log.filter(x=>x.tipo==='resposta')
  assert.equal(notas.find(x=>x.ref==='intens').valor,'8/10')
  assert.equal(notas.find(x=>x.ref==='alergia').confirmar,true)
  assert.ok(notas.every(x=>x.origem==='speech_recognized'))
  const vomitos=notas.filter(x=>x.ref==='vomito')
  assert.deepEqual(vomitos.map(x=>x.valor),['Não','Sim']);assert.equal(vomitos[1].revisa,vomitos[0].seq);assert.equal(vomitos[1].confirmar,true)
  const salvo=P.guardar(e,log)
  assert.ok(!JSON.stringify(salvo).includes('frase'))
  const recuperado=P.retomar(salvo)
  assert.equal(v(recuperado.estado,'intens'),'8/10');assert.equal(recuperado.estado.respostas.vomito.confirmar,true)
})
