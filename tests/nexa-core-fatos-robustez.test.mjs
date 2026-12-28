import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { conferir } from '../tools/core-offline/fatos/conferir.mjs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';
import { sha256 } from '../core/lib/util.mjs';

function preparar(pares, tamanho = 6) {
  const blocos = [];
  for (let i = 0; i < pares.length; i += tamanho) {
    const grupo = pares.slice(i, i + tamanho);
    blocos.push({ id: 'inventado#' + blocos.length,
      pares: grupo.map(([p,r,sim,nao,papel = 'paciente']) => ({p,r,papel})),
      saida: grupo.map(([, ,sim,nao],j) => sim == null && nao == null ? (j+1)+' | nada' :
        (j+1)+' | paciente | tem: '+(sim || '-')+' | não tem: '+(nao || '-')).join('\n') });
  }
  return { blocos, transcricao: pares.map(([p,r]) => p+'\n'+r).join('\n') };
}
function gerar(pares,tamanho) {
  const {blocos,transcricao} = preparar(pares,tamanho);
  const r = prontuarioPorFatos(blocos,transcricao);
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  assert.equal(r.auditoria.transcricao_sha256,sha256(transcricao));
  assert.equal(r.auditoria.elegivel_avaliacao,false);
  assert.equal(r.auditoria.elegivel_treino,false);
  assert.ok(r.auditoria.fatos.every(f => !f.confirmado_pelo_medico));
  return r;
}

test('uso atual fora da pergunta e tentativa anterior com efeito têm destinos próprios', () => {
  const r = gerar([
    ['Qual o problema?','Ardor ao urinar.','ardor ao urinar'],
    ['Pode estar grávida?','Não, tomo anticoncepcional.'],
    ['Tentou algo?','Tomei amoxicilina três dias e parei.','amoxicilina'],
    ['O que mais tentou?','Tomei dipirona e não melhorou.','dipirona'],
    ['Qual medicamento de uso diário?','Uso metformina 500 mg.','metformina 500 mg'],
  ]);
  const d = r.resposta.result;
  assert.match(d.medicacoes,/anticoncepcional/i);
  assert.match(d.medicacoes,/metformina 500 mg/i);
  assert.doesNotMatch(d.medicacoes,/amoxicilina|dipirona/i);
  assert.match(d.hda,/Fez uso de amoxicilina por 3 dias, interrompido/i);
  assert.match(d.hda,/Fez uso de dipirona e não melhorou/i);
  assert.equal(d.queixa_principal,'ardor ao urinar');
  assert.ok(r.auditoria.frases.some(f => f.campo === 'medicacoes' && f.provas.includes('Não, tomo anticoncepcional.')));
  assert.ok(r.auditoria.frases.some(f => f.campo === 'hda' && f.provas.includes('Tomei dipirona e não melhorou.')));
  for (const resposta of ['Não tomo anticoncepcional.','Talvez eu tome anticoncepcional.','Minha irmã toma anticoncepcional.','Vou tomar anticoncepcional.']) {
    const outro = gerar([['Pode estar grávida?',resposta,'anticoncepcional']]);
    assert.ok(!outro.auditoria.fatos.some(f => f.tipo === 'remedio' && f.valor === 'sim'),resposta);
  }
  const duas = gerar([['Tentou algum remédio?','Tomei dipirona e ibuprofeno, mas não melhorou.','dipirona; ibuprofeno']]);
  assert.match(duas.resposta.result.hda,/dipirona.*ibuprofeno.*não melhorou/i);
  assert.doesNotMatch(duas.resposta.result.medicacoes,/dipirona|ibuprofeno/i);
  const anterior = gerar([['Usa remédio?','Losartana 50 mg.','losartana 50 mg'],
    ['E a losartana?','Parei faz um mês.']]);
  assert.doesNotMatch(anterior.resposta.result.medicacoes,/losartana/i);
  assert.ok(anterior.auditoria.frases.some(f => f.campo === 'hda' && f.provas.includes('Losartana 50 mg.') && f.provas.includes('Parei faz um mês.')));
});

test('ressalva afirmativa e negativa sobrevivem sem linha do modelo, inclusive artefato de leitura', () => {
  for (const fala of ['Enjoada sim, mas não vomitei.','Enjoada sim, mas não o vomitei.']) {
    for (const sim of [null,'enjoo; vômito']) {
      const r = gerar([['O que sente?','Dor na barriga.','dor na barriga'],['Enjoada? Vomitou?',fala,sim]]);
      assert.match(r.resposta.result.hda,/\. Enjoo\. Nega vômito[s]?\./i);
      assert.doesNotMatch(r.resposta.result.hda,/[“”]|nega[^.]*enjoo/i);
      assert.ok(r.auditoria.fatos.some(f => f.valor === 'nao' && /vômit/.test(f.fato) && f.trecho === fala));
    }
  }
  const incerta = gerar([['Enjoada?','Enjoada sim, mas não sei se vomitei.','enjoo','vômito']]);
  assert.ok(!incerta.auditoria.fatos.some(f => /vômit/.test(f.fato)));
  const negada = gerar([['Está enjoada?','Não, mas estou tonta.','enjoo; tontura']]);
  assert.doesNotMatch(negada.resposta.result.hda,/refere enjoo/i);
});

test('queixa direta vem da fala inicial e palavra de outro par não ganha prova emprestada', () => {
  const r = gerar([
    ['Qual o problema?','Ardor ao urinar.','urina rosada; ardor ao urinar'],
    ['Como está a urina?','Urina rosada.','urina rosada'],
    ['Saiu sangue na urina?','Urina rosada.','sangue na urina'],
  ],2);
  assert.equal(r.resposta.result.queixa_principal,'ardor ao urinar');
  assert.equal((r.resposta.result.hda.match(/urina rosada/gi) || []).length,1);
  assert.doesNotMatch(r.resposta.result.hda,/sangue/i);
  assert.ok(r.auditoria.fatos.filter(f => /rosada/.test(f.fato)).every(f => f.trecho === 'Urina rosada.'));
  assert.ok(r.auditoria.descartes.some(d => /urina rosada/.test(d.linha)));
  const outraProva = gerar([
    ['Qual o problema?','Ardor ao urinar.','urina rosada; ardor ao urinar'],
    ['Qual a cor da urina?','Meio rosada.','urina rosada'],
  ]);
  assert.ok(outraProva.auditoria.fatos.filter(f => /rosada/.test(f.fato)).every(f => f.linha === 2));
  const invertida = gerar([['O que sente?','Tosse e dor no peito.','dor no peito; tosse']]);
  assert.equal(invertida.resposta.result.queixa_principal,'tosse');
  const extra = gerar([['O que sente?','Tosse.','tosse com catarro']]);
  assert.doesNotMatch(extra.resposta.result.hda,/catarro/i);
});

test('alergia em frase preserva agente e reação, sem afirmar o que foi negado', () => {
  const r = gerar([['Tem alergia?','Norfloxacino me deu manchas na pele.','norfloxacino']]);
  assert.equal(r.resposta.result.alergias,'norfloxacino (manchas na pele)');
  assert.ok(r.auditoria.frases.some(f => f.campo === 'alergias' && f.provas.includes('Norfloxacino me deu manchas na pele.')));
  const outro = gerar([['Tem alergia?','Amoxicilina causou coceira.']]);
  assert.equal(outro.resposta.result.alergias,'amoxicilina (coceira)');
  const fora = gerar([['Já tomou antibiótico?','Norfloxacino me deu manchas na pele.','norfloxacino; manchas na pele']]);
  assert.equal(fora.resposta.result.alergias,'norfloxacino (manchas na pele)');
  assert.doesNotMatch(fora.resposta.result.medicacoes,/norfloxacino/i);
  const negada = gerar([['Tem alergia?','Norfloxacino não me deu manchas.','norfloxacino']]);
  assert.ok(!negada.auditoria.fatos.some(f => f.tipo === 'alergia' && f.valor === 'sim'));
});

test('palavra estranha volta ao ouvido, sem trocar sintoma real por aproximação', () => {
  for (const [fala,leitura,esperada] of [
    ['Cansaço desde ontem.','cansaça desde ontem',/cansaço/i],
    ['Dor no braço.','dorimento no braço',/dor no braço/i],
    ['Torci o pé jogando vôlei.','torcimento do pé',/torção do pé/i],
    ['Ombro pesado.','florbento',/ombro pesado/i],
  ]) {
    const r = gerar([['O que aconteceu?',fala,leitura]]);
    assert.match(r.resposta.result.hda,esperada);
    assert.doesNotMatch(r.resposta.result.hda,/cansaça|dorimento|torcimento|florbento/i);
    assert.ok(r.auditoria.fatos.every(f => f.provas.includes(fala)));
  }
  const real = gerar([['O que sente?','Estou com vertigem.','tontura']]);
  assert.match(real.resposta.result.hda,/vertigem|tontura/i);
});

test('consulta de 48 pares: tempo da conferência, ordem, repetição, correções distantes e prova original', () => {
  // Uma única paciente fictícia; temas do roteiro urinário das regressões.
  const inicio = [
    ['O que a trouxe?','Ardor ao urinar.','ardor ao urinar'],
    ['Desde quando?','Faz dois dias.','há 2 dias'],
    ['Teve febre?','Sim.','febre'],
    ['Teve vômito?','Sim.','vômito'],
    ['Qual sua idade?','Quarenta anos.'],
    ['Vai ao banheiro toda hora?','Sim.','frequência urinária aumentada'],
    ['Como está a urina?','Urina rosada.','urina rosada'],
    ['Teve dor nas costas?','Não.','-','dor nas costas'],
    ['Tem diabetes?','Não.','-','diabetes'],
    ['Usa algum remédio?','Uso losartana 50 mg.','losartana 50 mg'],
    ['Tem alergia?','Não.','-','alergias'],
    ['Já fez cirurgia?','Não.','-','cirurgias'],
  ];
  const revisao = [
    ['Teve febre?','Sim.','febre'],
    ['Teve dor nas costas?','Não.','-','dor nas costas'],
    ['Teve vômito?','Sim.','vômito'],
    ['Vai ao banheiro toda hora?','Sim.','frequência urinária aumentada'],
    ['Como está a urina?','Urina rosada.','urina rosada'],
    ['Tem diabetes?','Não.','-','diabetes'],
    ['Já fez cirurgia?','Não.','-','cirurgias'],
    ['Vou examinar.','Pode.'],
  ];
  const fim = [
    ['Tem outros sintomas?','Aliás, não tive febre.'],
    ['Teve vômito?','Na verdade, não vomitei.','-','vômito'],
    ['Qual sua idade?','Na verdade, quarenta e dois anos.'],
    ['Algo mais?','Aliás, estou enjoada.','enjoo'],
  ];
  const pares = [...inicio,...revisao,...revisao,...revisao,...revisao,...fim];
  assert.equal(pares.length,48);
  const {blocos,transcricao} = preparar(pares,6);
  const t = performance.now();
  const c = conferir(blocos,transcricao);
  const ms = performance.now()-t;
  console.log('Conferência (48 pares):',ms.toFixed(1),'ms');
  assert.ok(ms < 5000,'Conferência demorou mais de 5 s');
  assert.equal(c.transcricao,transcricao);
  assert.ok(c.fatos.every((f,i) => i === 0 || c.fatos[i-1].id < f.id));
  const r = gerar(pares,6), d = r.resposta.result;
  assert.equal(d.meta_idade_anos,'42');
  assert.equal(d.queixa_principal,'ardor ao urinar');
  assert.match(d.hda,/ardor ao urinar[^.]*2 dias.*frequência urinária aumentada.*urina rosada.*enjoo/i);
  assert.match(d.hda,/Nega[^.]*febre[^.]*vômito/i);
  assert.doesNotMatch(d.hda,/(?:refere|\. )febre|(?:refere|\. )vômito/i);
  assert.equal((d.hda.match(/urina rosada/gi)||[]).length,1);
  assert.equal((d.comorbidades.match(/diabetes/gi)||[]).length,1);
  const neg = r.auditoria.frases.find(f => f.campo === 'hda' && /Nega/.test(f.texto));
  for (const prova of ['Teve febre?','Sim.','Aliás, não tive febre.','Na verdade, não vomitei.']) assert.ok(neg.provas.includes(prova),prova);
  assert.ok(r.auditoria.fatos.some(f => f.valor === 'sim' && f.fato === 'febre'));
  assert.ok(r.auditoria.avisos.some(a => a.motivo.includes('corrigida') && a.provas.includes('Aliás, não tive febre.')));
  assert.ok(r.auditoria.frases.find(f => f.campo === 'meta_idade_anos').provas.includes('Quarenta anos.'));
  const semCorrecao = gerar([['Teve febre?','Sim.','febre'],['Algo mais?','Aliás, tive tosse.','tosse']]);
  assert.match(semCorrecao.resposta.result.hda,/febre.*tosse/i);
});

test('a tela limita cada lista a três avisos e conserva o excedente em Ver mais', () => {
  class Elemento {
    constructor(tag) { this.tag = tag; this.children = []; }
    append(...filhos) { this.children.push(...filhos); }
    setAttribute() {}
  }
  const ids = new Map();
  const get = id => {
    if (!ids.has(id)) ids.set(id,new Elemento('div'));
    return ids.get(id);
  };
  const contexto = vm.createContext({
    document: {getElementById:get, createElement:tag => new Elemento(tag), addEventListener() {}},
    window: {addEventListener() {}},
    // A chamada inicial de estado fica pendente, sem conexão nem temporizador.
    fetch: () => new Promise(() => {}),
  });
  vm.runInContext(fs.readFileSync(new URL('../tools/core-offline/tela/app.js',import.meta.url),'utf8'),contexto);
  contexto.dados = {frases:[], prontuario:{}, conversa:[], avisos:[
    ...Array.from({length:5},(_,i) => 'Confira o remédio '+i+'.'),
    ...Array.from({length:3},(_,i) => 'Confira a resposta '+i+'.'),
    ...Array.from({length:4},(_,i) => 'Dado retirado '+i+'.'),
  ]};
  vm.runInContext('mostrarResultado(dados)',contexto);
  const [h1,med,mais,h2,conversa,detalhes] = get('lista-avisos').children;
  assert.equal(h1.textContent,'Medicações e alergias');
  assert.equal(h2.textContent,'Conversa e prontuário');
  assert.equal(med.children.length,3);
  assert.equal(conversa.children.length,3);
  assert.equal(mais.tag,'details');
  assert.equal(mais.children[0].textContent,'Ver mais');
  assert.deepEqual(mais.children[1].children.map(el => el.textContent),['Confira o remédio 3.','Confira o remédio 4.']);
  assert.equal(detalhes.children[1].children.length,3);
  assert.equal(detalhes.children[2].children[0].textContent,'Ver mais');
  assert.equal(detalhes.children[2].children[1].children.length,1);
  assert.equal(get('lista-avisos').children.length,6);
});

test('correção de tempo, dose e lado vincula a fala anterior, enquanto acréscimo mantém os dois relatos', () => {
  const prazo = gerar([
    ['O que sente?','Tosse.','tosse'],
    ['Desde quando?','Faz dois dias.'],
    ['Teve febre?','Não.','-','febre'],
    ['Desde quando?','Na verdade, faz três dias.'],
  ],2);
  assert.match(prazo.resposta.result.hda,/tosse, há 3 dias/i);
  assert.doesNotMatch(prazo.resposta.result.hda,/2 dias/i);
  assert.ok(prazo.auditoria.frases.some(f => /3 dias/.test(f.texto) && f.provas.includes('Faz dois dias.') && f.provas.includes('Na verdade, faz três dias.')));
  const lado = gerar([
    ['O que sente?','Dor no braço direito.','dor no braço direito'],
    ['Teve febre?','Não.','-','febre'],
    ['Onde dói?','Na verdade, dor no braço esquerdo.','dor no braço esquerdo'],
  ],2);
  assert.match(lado.resposta.result.hda,/braço esquerdo/i);
  assert.doesNotMatch(lado.resposta.result.hda,/direito/i);
  assert.ok(lado.auditoria.frases.some(f => f.campo === 'hda' && f.provas.includes('Dor no braço direito.') && f.provas.includes('Na verdade, dor no braço esquerdo.')));
  const acrescimo = gerar([
    ['O que sente?','Dor no braço direito.','dor no braço direito'],
    ['Onde mais dói?','Aliás, dor no braço esquerdo também.','dor no braço esquerdo'],
  ]);
  assert.match(acrescimo.resposta.result.hda,/direito.*esquerdo/i);
  const dose = gerar([
    ['Qual medicamento usa?','Losartana 50 mg.','losartana 50 mg'],
    ['Qual medicamento usa?','Na verdade, losartana 25 mg.','losartana 25 mg'],
  ]);
  assert.match(dose.resposta.result.medicacoes,/losartana 25 mg/i);
  assert.doesNotMatch(dose.resposta.result.medicacoes,/50 mg/i);
  assert.ok(dose.auditoria.frases.some(f => f.campo === 'medicacoes' && f.provas.includes('Losartana 50 mg.')));
});

test('paráfrase clínica fica, sangue precisa ser dito e uso sem nome não vira frase vazia', () => {
  const a = gerar([['O que sente?','Tosse.','tosse'],['Está comendo?','Come pouco, mas bebe bem.','apetite reduzido, ingestão adequada']]);
  assert.match(a.resposta.result.hda,/apetite reduzido/i);
  const b = gerar([['O que sente?','Tosse.','tosse'],['Viu sangue na urina?','Hoje veio meio rosada.','sangue na urina hoje']]);
  assert.doesNotMatch(b.resposta.result.hda,/sangue/i); assert.match(b.resposta.result.hda,/rosada/i);
  const c = gerar([['O que sente?','Tosse.','tosse'],['Toma remédio?','Tomava, parei faz um ano.','-']]);
  assert.doesNotMatch(c.resposta.result.hda,/uso de\s*[,.]/i);
});
