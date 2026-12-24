/* Radar piloto: casos sintéticos, sem rótulo de quem falou (como a transcrição ao vivo). */
const test=require('node:test'),assert=require('node:assert/strict'),P=require('../piloto-radar/core.js')
const conversa=linhas=>{const e=P.novoEstado();for(const l of linhas)P.ouvir(e,l);return e}
const v=(e,id)=>e.respostas[id]?.v
test('GECA: respostas curtas da conversa são entendidas',()=>{
  const e=conversa(['Estou com diarreia desde ontem.','Tem sangue, muco ou pus nas fezes?','Não.','Teve febre?','Não, não tive.','Quantas vezes foi ao banheiro?','Umas seis vezes.','Está com dor na barriga?','Sim, um pouco.','Teve vômito?','Vomitei duas vezes.','Está conseguindo tomar líquido?','Sim.','Tem alergia a algum remédio?','Não.'])
  assert.deepEqual(e.hipoteses,['geca'])
  for(const[id,x]of[['sangue','Não'],['febre','Não'],['evac','6'],['dorabd','Sim'],['vomito','Sim'],['liquido','Sim'],['alergia','Não'],['tempo','desde ontem']])assert.equal(v(e,id),x,id)
  assert.match(e.respostas.sangue.frase,/sangue.*→ Não/)
})
test('respiratório: esforço, catarro e temperatura falada',()=>{
  const e=conversa(['Tô com falta de ar e uma tosse.','Começou de repente?','Não, foi aos poucos.','Piora quando faz esforço?','Isso, quando subo escada.','A tosse é seca ou com catarro?','Com catarro amarelo.','Teve febre?','Tive, trinta e oito e meio.'])
  assert.equal(v(e,'subita'),'Não');assert.equal(v(e,'esforco'),'Sim');assert.equal(v(e,'tosse'),'Com catarro');assert.equal(e.respostas.tosse.extra,'amarelo');assert.equal(v(e,'febre'),'Sim');assert.equal(e.respostas.febre.extra,'38,5 °C')
})
test('não inventa: resposta incerta, sem pergunta ou pergunta sem resposta não marca',()=>{
  const e=conversa(['Estou com diarreia.','Tem sangue nas fezes?','Não sei dizer.','Teve febre?','Deixa eu ver o exame.','Sim.'])
  assert.equal(v(e,'sangue'),undefined);assert.equal(v(e,'febre'),undefined);assert.equal(v(e,'dorabd'),undefined)
})
test('pergunta do médico não vira achado; negativa não abre hipótese',()=>{
  const e=conversa(['Teve febre?','Você está com diarreia?','Não.','Sem tosse.'])
  assert.deepEqual(e.hipoteses,[]);assert.equal(v(e,'febre'),undefined)
})
test('no máximo três perguntas em foco; respondida sai e a próxima entra',()=>{
  const e=conversa(['Estou com diarreia.']);const antes=P.emFoco(e).map(q=>q.id);assert.equal(antes.length,3)
  P.gravar(e,antes[0],{v:'Não',origem:'clique'});assert.ok(!P.emFoco(e).map(q=>q.id).includes(antes[0]));assert.equal(P.emFoco(e).length,3)
})
test('clique do médico prevalece sobre a escuta e pode ser desfeito',()=>{
  const e=conversa(['Estou com diarreia.']);P.gravar(e,'febre',{v:'Não',origem:'clique'});P.ouvir(e,'Tive febre.');assert.equal(v(e,'febre'),'Não')
  P.desfazer(e,'febre');assert.equal(v(e,'febre'),undefined)
})
test('nome solto depois da pergunta fica a confirmar; comentário do médico não é captado',()=>{
  const e=conversa(['Usa algum remédio todo dia?','Losartana.']);assert.equal(e.respostas.medic.extra,'Losartana');assert.equal(e.respostas.medic.confirmar,true);assert.ok(P.antesDeLiberar(e).perguntas.includes('Medicações'))
  assert.equal(conversa(['Usa algum remédio todo dia?','Vou examinar.']).respostas.medic,undefined)
})
test('perfil e sinais vitais: classificação só com faixa; vazio é não aferido',()=>{
  assert.equal(P.modeloExame({sexo:'F',faixa:'lactente'}),'Lactente menina');assert.equal(P.modeloExame({sexo:'M',faixa:'adulto'}),'Homem')
  const c=(k,x,faixa,idade)=>P.classificar(k,P.lerVital(k,x),{faixa,idade})
  assert.equal(c('sat','92','adulto'),'baixo');assert.equal(c('fc','130','lactente'),'','sem idade não classifica');assert.equal(c('fc','130','adulto'),'alto');assert.equal(c('pa','12x8','adulto'),'normal');assert.equal(c('pa','90x60','crianca'),'');assert.equal(c('sat','92',undefined),'')
  assert.ok(P.lerVital('sat','920').erro);assert.equal(P.textoVitais({pa:'12x8',sat:'92',fc:''}),'PA 120x80 mmHg, Sat 92%')
})
test('FC de 150: normal aos 3 meses, limítrofe com 1 ano, alta aos 5 anos',()=>{
  const c=(k,x,faixa,idade)=>P.classificar(k,P.lerVital(k,x),{faixa,idade})
  assert.equal(c('fc','150','lactente','3-6m'),'normal');assert.equal(c('fc','150','lactente','12-18m'),'limitrofe');assert.equal(c('fc','150','crianca','4-6a'),'alto');assert.equal(c('fc','95','lactente','3-6m'),'baixo')
  assert.equal(c('fr','45','lactente','0-3m'),'normal');assert.equal(c('fr','45','crianca','4-6a'),'alto')
  for(const f of Object.values(P.IDADES))for(const x of f)for(const l of[x[2],x[3]])assert.deepEqual([...l].sort((a,b)=>a-b),l,x[0])
})
test('antes de liberar: alarmes primeiro; alarme positivo aparece',()=>{
  const e=conversa(['Estou com diarreia.']);const a=P.antesDeLiberar(e);assert.equal(a.perguntas[0],'Sangue, muco ou pus');assert.ok(a.vitais.includes('Sat'))
  P.gravar(e,'sangue',{v:'Sim',origem:'clique'});assert.ok(P.alarmes(e).some(x=>x.startsWith('Sangue')))
})
