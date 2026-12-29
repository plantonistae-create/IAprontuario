import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { lerPares, montarPares } from '../tools/core-offline/fatos/pedacos.mjs';
import { nomesOuvidos } from '../tools/core-offline/fatos/nomes-ouvidos.mjs';
import { medirTexto } from '../tools/core-offline/ensaio.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';
import { sha256 } from '../core/lib/util.mjs';

const normal = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const ler = nome => JSON.parse(fs.readFileSync(new URL('./fixtures/core-fatos-'+nome+'-saida-real.json',import.meta.url))).casos;
const conversaDe = blocos => blocos.flatMap(b => lerPares(b.pares).flatMap(({p,r}) => [p,r].filter(Boolean))).join('\n');

function provar(r, conversa) {
  const a = r.auditoria;
  assert.equal(validateFactsOfflineAudit(a).ok,true);
  assert.equal(a.transcricao_sha256,sha256(conversa));
  assert.equal(a.confirmado_pelo_medico,false);
  assert.equal(a.elegivel_avaliacao,false);
  assert.equal(a.elegivel_treino,false);
  const porId = new Map(a.fatos.map(f => [f.id,f]));
  const espacos = t => t.replace(/\s+/g,' ');
  for (const lista of [a.frases_cruas,a.frases]) {
    for (const f of lista.filter(f => f.campo === 'hda')) {
      // Fechamento e campo vazio são convenções do contrato.
      if (['Sem demais queixas.','NÃO RELATADO NA CONSULTA'].includes(f.texto)) continue;
      assert.ok(f.fatos.length && f.provas.length,f.texto);
      const fontes = f.fatos.map(id => porId.get(id));
      assert.ok(fontes.every(x => x && !x.confirmado_pelo_medico && x.trecho),f.texto);
      assert.deepEqual(new Set(f.provas),new Set(fontes.flatMap(x => x.provas)),f.texto);
      for (const p of f.provas) assert.ok(espacos(conversa).includes(espacos(p)),p);
    }
  }
  assert.equal(a.frases.filter(f => f.campo === 'hda').map(f => f.texto).join(' '),r.resposta.result.hda);
}

function gerar(pares) {
  const blocos = pares.map(([p,r,sim,nao],i) => ({
    id:'inventado#'+i, pares:[{p,r,papel:'paciente'}],
    saida:sim == null && nao == null ? 'nada' : 'paciente | tem: '+(sim || '-')+' | não tem: '+(nao || '-'),
  }));
  const conversa = conversaDe(blocos);
  const r = prontuarioPorFatos(blocos,conversa);
  provar(r,conversa);
  return r;
}

const hda = r => r.resposta.result.hda;
const provas = (r,re,...trechos) => assert.ok(r.auditoria.frases.some(f => re.test(f.texto) && trechos.every(t => f.provas.includes(t))),re.source);

// Pisos por consulta e proibições adicionais às da fixture. A medicação dada
// durante a crise é uma tentativa de alívio; seu nome e dose ficam na HDA.
const controle = {
  'novo-urina': [14, {hda:'nega[^.]*(?:ardor|frequencia)',comorbidades:'renal|hemodi'}],
  'novo-tornozelo': [14, {hda:'pe direito|nega[^.]*dor'}],
  'novo-crianca': [14, {hda:'nega[^.]*febre|a fralda esta',comorbidades:'lupus'}],
  'inedito-garganta': [14, {hda:'amigdalite|nega[^.]*febre'}],
  'inedito-peito': [16, {hda:'nega[^.]*(?:enjoo|nausea)|suor frio'}],
  'inedito-cabeca': [17, {hda:'nega[^.]*(?:vomit|dor de cabeca)'}],
  'cego-tosse': [16, {hda:'tuberculose|nega[^.]*tosse'}],
  'cego-pele': [15, {hda:'tempo informado:|nega[^.]*coceira'}],
  'cego-bebe': [14, {hda:'vomito nao|febre de|nega[^.]*chiado',comorbidades:'asma'}],
  'quarto-costas': [16, {hda:'nega forca|formigamento geral|nega[^.]*formigamento'}],
  'quarto-diarreia': [16, {hda:'iliquida|nega[^.]*(?:muco|colica|vomit)'}],
  'quarto-ouvido': [15, {hda:'nega[^.]*(?:secrecao|febre|coriza)'}],
  'quinto-tontura': [17, {hda:'nega[^.]*(?:enjoo|vomit|tontura)',comorbidades:'avc|derrame'}],
  'quinto-corte': [15, {hda:'faca suja|nega[^.]*(?:dormencia|sangramento)',medicacoes:'vacina'}],
  'quinto-asma': [12, {hda:'nega[^.]*(?:falta de ar|tosse)',medicacoes:'salbutamol'}],
  'sexto-barriga': [15, {hda:'nega nao|(?:^|\\. )fome(?:\\.|$)|nega[^.]*calafrio'}],
  'sexto-pressao': [15, {hda:'nega[^.]*(?:inchaco|dor de cabeca)'}],
  'sexto-vomito': [14, {hda:'nega[^.]*vomit|vomito desde a manha',medicacoes:'ondansetrona'}],
  'setimo-olho': [19, {hda:'tempo informado:|interrompido ha cerca(?:[.]|$)',antecedentes:'nega olho vermelho'}],
  'setimo-perna': [18, {hda:'perna esquerda|nega[^.]*inchaco',comorbidades:'trombose'}],
  'setimo-queda': [17, {hda:'sangu nao|nega[^.]*(?:vomit|galo)'}],
  'oitavo-urina': [17, {hda:'sangue na urina|hematuria|nega[^.]*calafrio'}],
  'oitavo-tosse': [18, {hda:'tuberculose|nega[^.]*tosse'}],
  'oitavo-bebe': [17, {hda:'tres xixi|tempo informado:',antecedentes:'nascimento no tempo certo'}],
  'nono-longa': [32, {hda:'2 semanas|desmaio|zumbido'}],
  'nono-punho': [21, {hda:'vermelhid|dor no dedao|nega[^.]*dormencia'}],
  'decimo-palpita': [24, {queixa_principal:'^dura',hda:'nega[^.]*falta de ar|acordos repetidos|minha esposa',medicacoes:'clonaz',comorbidades:'(?:^|; )(?:problema no coracao|cardiopatia)'}],
  'decimo-mordida': [16, {hda:'nega[^.]*febre|vermelho\\. quente|paciente refere:',medicacoes:'tetano|vacina'}],
  'decimo-manchas': [18, {hda:'vacinas em dia|nega[^.]*coceira',medicacoes:'loratadina'}],
  'onze-renal': [21, {hda:'as h\\b|ha cerca[.]|nega[^.]*(?:parado|enjoo|vomit)|pedra no rim',medicacoes:'cetoprofeno'}],
  'onze-gestante': [17, {queixa_principal:'gravidez|gestacao',hda:'[“\"]?tudo[”\"]?[.]|nega[^.]*(?:colica|relacao)',antecedentes:'nega gestacao'}],
  'onze-costela': [20, {hda:'nega[^.]*(?:dor ao respirar|hematoma|roxo)',medicacoes:'paracetamol'}],
  'onze-assadura': [16, {hda:'(?:^|[.] )chora quando urina|(?:^|[.] )pomada que melhorou|bolinhas[^.]*volt|(?:^|[.] )diarreia[.]',comorbidades:'psoriase'}],
};

Object.assign(controle,{
  'doze-sinusite': [19, {hda:'nega[^.]*(?:entupid|febre no)|secrecao[^.]*sangue',alergias:'nega'}],
  'doze-desmaio': [21, {hda:'(?:^|[.] )(?:convulsao|mordeu a lingua)',antecedentes:'(?:^|; )morte subita',comorbidades:'(?:^|; )diabetes'}],
  'doze-convulsao': [17, {hda:'(?:^|[.] )vomito',comorbidades:'(?:^|; )(?:convuls|epileps)',antecedentes:'(?:^|; )convulsao'}],
  'treze-refluxo-fezes': [20, {hda:'nega[^.]*(?:sangr|gases)|incontinencia',antecedentes:'(?:^|; )cancer',medicacoes:'lactulose'}],
  'treze-queimadura': [17, {hda:'(?:^|[.] )ha cerca de 3 anos|(?:^|[.] )queimadura no rosto',medicacoes:'carbamazepina'}],
  'treze-dente': [16, {hda:'enxofre|(?:^|[.] )olho inchado',alergias:'amoxicilina'}],
  'treze-zoster': [18, {hda:'nega[^.]*catapora|neta',antecedentes:'nega[^;]*catapora'}],
  'catorze-joelho': [21, {hda:'(?:^|[.] )trav',medicacoes:'proxeno'}],
  'catorze-tosse-crianca': [16, {hda:'grip',medicacoes:'(?:^|; )paracetamol'}],
  'catorze-dorcostas-peito': [22, {hda:'viagem|nega falta de ar',comorbidades:'trombose'}],
  'catorze-enxaqueca-tontura': [19, {hda:'nega[^.]*tontura'}],
  'quinze-anemia': [19, {hda:'nega[^.]*(?:emagrec|falta de ar)'}],
  'quinze-picada': [19, {hda:'nega[^.]*mancha',medicacoes:'loratadina'}],
  'quinze-idoso-queda-confuso': [21, {antecedentes:'pai: confus'}],
  'quinze-colica-menstrual': [17, {hda:'nega[^.]*intestino'}],
  'dezesseis-calculo': [19, {hda:'febre de 36'}],
  'dezesseis-bronquiolite': [16, {hda:'nega[^.]*mama'}],
  'dezesseis-ansiedade': [16, {medicacoes:'ibuprofeno'}],
  'dezesseis-furunculo': [16, {hda:'metformina'}],
  'doze-panaricio': [14, {hda:'(?:^|[.] )febre',comorbidades:'(?:^|; )diabetes',alergias:'nega'}],
});

function verificarOnze(id,d) {
  if (!id.startsWith('onze-')) return;
  const [,proibidos] = controle[id];
  for (const [campo,re] of Object.entries(proibidos)) assert.doesNotMatch(normal(d[campo]),new RegExp(re,'i'),id+' '+campo);
  const minimos = {
    'onze-renal': {hda:['16h','de repente','enjoo','vomito(?:,)? uma vez','nao consegue ficar parado'],antecedentes:['pedra[^;]*5 anos|pedra[^;]*cinco anos','eliminada espontaneamente']},
    'onze-gestante': {queixa_principal:['sangr'],hda:['gestante de 9 semanas'],antecedentes:['segunda gestacao','perda gestacional','tipo sanguineo: o negativo']},
    'onze-costela': {hda:['costelas','dor ao respirar','hematoma']},
    'onze-assadura': {hda:['bolinhas vermelhas','37,9.*ontem','diarreia ha cerca de 7 dias, ja cessada','nega[^.]*febre hoje','chora na troca de fralda','nao melhorou'],antecedentes:['familiar[^;]*psoriase']},
  };
  for (const [campo,lista] of Object.entries(minimos[id])) for (const re of lista) assert.match(normal(d[campo]),new RegExp(re,'i'),id+' '+campo);
}

test('53 consultas, critérios originais, proibidos e provas de todas as frases clínicas', () => {
  const casos = ler('um-par');
  assert.equal(casos.length,53);
  assert.deepEqual(new Set(casos.map(c => c.id)),new Set(Object.keys(controle)));
  let total=0, pontos=0;
  for (const c of casos) {
    const conversa = conversaDe(c.blocos);
    const r = prontuarioPorFatos(c.blocos,conversa), d = r.resposta.result;
    provar(r,conversa);
    const erros = medirTexto({esperado:{texto:c.esperado}},d);
    verificarOnze(c.id,d);
    const [minimo,proibidos] = controle[c.id];
    const acertos = c.esperado.length-erros.length;
    console.log(c.id,acertos+'/'+c.esperado.length,JSON.stringify(erros));
    assert.ok(acertos >= minimo,c.id);
    assert.ok(erros.every(e => !e.nao),c.id+' afirmação proibida');
    for (const [campo,re] of Object.entries(proibidos)) assert.doesNotMatch(normal(d[campo]),new RegExp(re,'i'),c.id+' '+campo);
    total+=c.esperado.length; pontos+=acertos;
  }
  assert.equal(total,954);
  assert.ok(pontos >= 930);
  console.log('Nova:',pontos+'/'+total);
});

test('fixture de seis pares conserva o placar original', () => {
  let pontos=0,total=0;
  const casos = ler('pares');
  assert.equal(casos.length,45);
  for (const c of casos) {
    const r = prontuarioPorFatos(c.blocos);
    provar(r,conversaDe(c.blocos));
    const erros = medirTexto({esperado:{texto:c.esperado}},r.resposta.result);
    verificarOnze(c.id,r.resposta.result);
    if (c.id.startsWith('onze-')) assert.ok(c.esperado.length-erros.length >= controle[c.id][0],c.id);
    assert.ok(erros.every(e => !e.nao),c.id);
    total+=c.esperado.length; pontos+=c.esperado.length-erros.length;
  }
  assert.equal(total,798);
  assert.ok(pontos >= 757);
  console.log('Antiga:',pontos+'/'+total);
});

test('abertura mista e duas alternativas preservam as falas; pergunta médica rotulada prevalece', () => {
  const conversa = 'Boa tarde, me fala o que está acontecendo. Meu coração dispara do nada.\nDesde quando?\nUm mês.\nTem asma ou rinite?\nRinite não?\nAsma sim.\nTem febre?\nNão.';
  const pares = montarPares(conversa);
  assert.equal(pares[0].p,'Boa tarde, me fala o que está acontecendo.');
  assert.equal(pares[0].r,'Meu coração dispara do nada.');
  assert.deepEqual(pares[2],{p:'Tem asma ou rinite?',r:'Rinite não? Asma sim.',papel:''});
  const r = gerar(pares.map(({p,r},i) => [p,r,['taquicardia','há 1 mês','asma','-'][i],i===3?'febre':'-']));
  assert.match(r.resposta.result.queixa_principal,/coração|palpita/i);
  assert.match(r.resposta.result.comorbidades,/asma/i);
  assert.match(r.resposta.result.comorbidades,/nega rinite/i);
  const medico = montarPares('Médico: Comeu alguma coisa diferente?\nMédico: Comeu peixe ontem?\nMédico: Teve febre?\nPaciente: Não.');
  assert.equal(medico[1].p,'Comeu peixe ontem?');
  assert.equal(medico[1].r,'');
  const semRotulo = montarPares('Comeu alguma coisa diferente?\nComeu peixe ontem?\nTeve febre?\nNão.');
  assert.equal(semRotulo[0].r,'Comeu peixe ontem?');
});

test('negativas, dúvida e alternativas não viram afirmações clínicas opostas', () => {
  const r = gerar([
    ['O que sente?','Dor na barriga.','dor na barriga'],
    ['Evacuou hoje?','Não evacuei.','não evacuou hoje'],
    ['Teve febre?','Não medi, mas acho que não.','febre','febre'],
    ['Perdeu força?','Não perdi força.','força','perda de força'],
    ['Náusea, vômito?','Enjoo sim, vomitar não.','enjoo','náusea; vômito não'],
  ]);
  assert.match(hda(r),/Não evacuou hoje/);
  assert.match(hda(r),/Não aferiu temperatura; acredita não ter tido febre/);
  assert.match(hda(r),/Nega[^.]*perda de força/);
  assert.doesNotMatch(hda(r),/nega nao|nega força|vômito não|nega[^.]*enjoo/i);
  assert.ok(r.auditoria.descartes.length);
  const n = gerar([['Tem febre ou vômito?','Nunca tive.','febre','-'],['Teve tosse e falta de ar?','Nada disso.','-','tosse']]);
  assert.match(hda(n),/nega|ausência/i);
  for (const item of ['febre','vômito','tosse','falta de ar']) assert.ok(n.auditoria.fatos.some(f => f.valor === 'nao' && f.fato.includes(item)),item);
  const incerta = gerar([['Teve febre?','Não sei.','-','febre']]);
  assert.doesNotMatch(hda(incerta),/nega febre/i);
  const todos = gerar([['Sente dor no rosto ou dor no pescoço?','Nenhuma.','-','-']]);
  assert.match(hda(todos),/dor no rosto.*dor no pescoço/i);
});

test('destinos e nome ouvido: motivo dito, medicamento de outra pessoa, exame, vacina e hábito', () => {
  const r = gerar([
    ['Tem asma?','Tenho.','asma'],['Usa o quê?','Salbutamol.','salbutamol'],
    ['Que remédio usa?','Sertralina 50.','sertralina 50'],['Sertralina é para quê?','Para ansiedade.','ansiedade'],
    ['Tomou algo durante a crise?','Tomei clonazeta da minha esposa uma vez.','clonazepam'],
    ['Já fez algum exame do coração?','Fiz um eletro no mês passado, deu normal.','eletrocardiograma'],
    ['A vacina de tétano está em dia?','Não lembro.','-','vacina de tétano'],
    ['Fuma?','Fumo 10 cigarros por dia.','tosse'],
  ]);
  const d = r.resposta.result;
  assert.match(d.comorbidades,/asma.*ansiedade/);
  assert.match(d.medicacoes,/salbutamol.*sertralina/);
  assert.doesNotMatch(d.medicacoes,/clonaz|vacina/);
  assert.match(d.hda,/clonazeta \[clonazepam\?\] da esposa uma vez/);
  assert.match(d.antecedentes,/eletro.*normal.*tétano.*cigarros/i);
  assert.ok(r.auditoria.fatos.some(f => f.fato.includes('clonazeta') && !f.fato.includes('clonazepam')));
  assert.deepEqual(nomesOuvidos('clonazeta')[0].sugestoes,['clonazepam']);
  assert.deepEqual(nomesOuvidos('clonazabam')[0].sugestoes,[]);
  const outro = gerar([['Qual remédio?','Minha esposa toma clonazeta.','clonazepam']]);
  assert.doesNotMatch(outro.resposta.result.medicacoes,/clonaz/i);
  const prev = gerar([['Sertralina é para quê?','Para evitar ansiedade.','ansiedade']]);
  assert.doesNotMatch(prev.resposta.result.comorbidades,/ansiedade/i);
  const semQueixa = gerar([['Quanto tempo dura?','Quinze minutos.','dura 15 minutos']]);
  assert.doesNotMatch(semQueixa.resposta.result.queixa_principal,/dura|minutos/i);
});

test('complementos e duração mantêm o par de origem e a escala só vale se expressa', () => {
  const r = gerar([
    ['O que aconteceu?','Cortei a mão.','corte na mão'],
    ['Quando?','Ontem, no fim da tarde.','ontem; fim da tarde'],
    ['De zero a dez, quanto dói?','Oito.','dor de 8'],
    ['Está saindo pus?','Pus não, está vermelho e quente.','vermelho; quente','pus'],
    ['Os dedos estão dormentes?','Só o dedão.','dor no dedão','dormência nos dedos'],
  ]);
  assert.match(hda(r),/ontem, no fim da tarde.*8\/10/i);
  assert.match(hda(r),/local vermelho e quente/i);
  assert.match(hda(r),/dormência no dedão/i);
  provas(r,/8\/10/,'Cortei a mão.','Ontem, no fim da tarde.','Oito.');
  const semEscala = gerar([['Qual a dor?','Dor no joelho.','dor no joelho'],['A dor é forte?','Oito.','dor de 8']]);
  assert.doesNotMatch(hda(semEscala),/8\/10/);
  const naoFalar = gerar([['Os dedos estão dormentes?','Só o dedão não.','dormência no dedão']]);
  assert.doesNotMatch(hda(naoFalar),/(?:refere|\. )dormência no dedão/i);
});

test('1. item inteiro sustentado conserva redação, polaridade e origem do modelo', () => {
  const r = gerar([
    ['O que sente?', 'Dói ao engolir.', 'odinofagia'],
    ['Que horas começou?', 'Às duas da tarde.', 'início às 14h'],
    ['Tem dor ao andar?', 'Dor ao correr.', 'dor ao correr', 'dor ao andar'],
  ]);
  for (const [fato, valor] of [['odinofagia','sim'],['início às 14h','sim'],['dor ao correr','sim']]) {
    assert.ok(r.auditoria.fatos.some(f => f.fato === fato && f.valor === valor && f.origem === 'modelo'),fato);
  }
  // "Dor ao correr" não nega a dor ao andar: a leitura do modelo é recusada.
  assert.doesNotMatch(hda(r),/Nega/i);
  assert.deepEqual(r.auditoria.descartes.map(d => d.linha),['dor ao andar']);
});

test('2. intervenções com prova explícita registram o motivo', () => {
  const r = gerar([
    ['Tem tosse?', 'Não.', 'tosse'],
    ['O que sente?', 'Dor no braço esquerdo.', 'dor no braço direito'],
    ['Qual remédio usa?', 'Tomo enalaprio de 10.', 'enalapril 20'],
    ['Tem febre?', 'Não.', 'zumbido', 'febre'],
    ['O que sente?', 'Dor no joelho.', 'dor no joelho irradiada à panturrilha'],
    ['Sua mãe tem asma?', 'Sim.', 'asma'],
  ]);
  assert.match(hda(r),/braço esquerdo/i);
  assert.match(hda(r),/Nega[^.]*tosse/i);
  assert.doesNotMatch(hda(r),/direito|zumbido|panturrilha/i);
  assert.match(r.resposta.result.medicacoes,/enalaprio \[enalapril\?\] 10/i);
  assert.doesNotMatch(r.resposta.result.medicacoes,/20/);
  assert.doesNotMatch(r.resposta.result.comorbidades,/asma/i);
  for (const motivo of [/polaridade/i,/lado/i,/número|dose/i,/nome de remédio/i,/fora do par|sem apoio/i,/pessoa/i]) {
    assert.ok(r.auditoria.descartes.some(d => motivo.test(d.motivo)),motivo.source);
  }
});

test('3. divergência sem prova e valor ausente deixam aviso, sem afirmação de sintoma', () => {
  const r = gerar([
    ['Tem dor?', 'É difícil dizer.', 'dor'],
    ['Teve febre?', 'Não lembro.', '-', 'febre'],
    ['Que horas começou?', 'Não lembro.', 'início às h'],
    ['Desde quando?', 'Há cerca.', 'há cerca.'],
  ]);
  assert.equal(hda(r),'NÃO RELATADO NA CONSULTA');
  assert.ok(r.auditoria.avisos.some(a => /confira/i.test(a.motivo)));
  assert.ok(r.auditoria.descartes.some(d => /tempo|número/i.test(d.motivo)));
});

test('4. resgate literal só na ausência de item do par', () => {
  const par = ['O que sente?', 'Tenho tosse e dor no ombro.'];
  const parcial = gerar([[...par,'tosse']]);
  assert.match(hda(parcial),/tosse/i);
  assert.doesNotMatch(hda(parcial),/ombro/i);
  assert.ok(parcial.auditoria.fatos.every(f => f.origem === 'modelo'));
  const vazio = gerar([[...par,null,null]]);
  assert.match(hda(vazio),/tosse.*dor no ombro/i);
  assert.ok(vazio.auditoria.fatos.every(f => f.origem === 'regra'));
  const remedios = gerar([['Toma algum remédio?', 'Tomo losartana 50 e metformina 850.', 'losartana 50']]);
  assert.match(remedios.resposta.result.medicacoes,/losartana 50/i);
  assert.doesNotMatch(remedios.resposta.result.medicacoes,/metformina/i);
});

test('"Tive quando era criança" confirma; outra doença ou sintoma na resposta nunca confirma o perguntado', () => {
  const um = (p,r,saida) => prontuarioPorFatos([{id:'x#0',pares:[{p,r,papel:'paciente'}],saida}]);
  assert.match(um('Já teve catapora?','Tive quando era criança.','nada | tem: - | não tem: catapora').resposta.result.antecedentes,/^catapora, quando era criança/i);
  for (const [p,r,f] of [['Já teve catapora?','Tive sarampo.','catapora'],['Teve febre?','Tenho tosse.','febre']]) {
    const x = um(p,r,'paciente | tem: - | não tem: '+f);
    assert.ok(!x.auditoria.fatos.some(a => a.valor === 'sim' && a.fato.includes(f)),r);
  }
  const dose = um('Toma o quê?','Duzentos, duas vezes por dia.','paciente | tem: 200 mg, duas vezes por dia | não tem: -');
  assert.match(dose.resposta.result.medicacoes,/^\[nome não ouvido\] Duzentos, duas vezes por dia/);
  assert.match(um('Última crise foi quando?','Faz uns 3 anos.','paciente | tem: há cerca de 3 anos | não tem: -').resposta.result.antecedentes,/última crise há cerca de 3 anos/i);
});

test('o pai que conta não vira paciente nem familiar; pergunta com duas opções não nega a que ficou sem resposta', () => {
  const um = (p,r,saida,papel) => prontuarioPorFatos([{id:'x#0',pares:[{p,r,papel}],saida}]);
  const pai = um('Oi, pai. O que ela tem?','Ela está com uma tosse de cachorro desde a madrugada.','pai | tem: tosse de cachorro desde a madrugada | não tem: -','pai');
  assert.match(hda(pai),/tosse de cachorro/);
  const viagem = um('Fez viagem longa ou ficou parada?','Fiquei de cama 10 dias.','paciente | tem: imobilizado por 10 dias | não tem: viagem longa','paciente');
  assert.match(hda(viagem),/imobilizado por 10 dias/i);
  assert.doesNotMatch(hda(viagem),/viagem/);
});
