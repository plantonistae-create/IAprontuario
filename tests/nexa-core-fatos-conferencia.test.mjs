import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { conferir, numeros } from '../tools/core-offline/fatos/conferir.mjs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { medirTexto } from '../tools/core-offline/ensaio.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';

const bloco = (q, r, fato, prova = r) => ({
  id: 'inventado#0', conversa: q + '\n' + r, saida: fato + ' | ' + prova,
});

// Cada par tem uma expectativa clínica explícita, independente da saída simulada.
const verdadeiros = [
  ['O que sente?', 'Meu olho fica pinicando.', 'sintoma | sim | irritação ocular', /pinicando/],
  ['O que sente?', 'Arde quando faço xixi.', 'sintoma | sim | ardor ao urinar', /ardor|arde/],
  ['Tem febre?', 'Também não.', 'sintoma | não | febre', /^febre$/],
  ['Algum vômito?', 'Não, nada disso.', 'sintoma | não | vômito', /^vômito/],
  ['Tem alergia?', 'Que eu saiba, nenhuma.', 'alergia | não | alergias', /alergia/],
  ['Teve tosse?', 'Tosse não.', 'sintoma | não | tosse', /^tosse$/],
  ['Febre ou calafrios?', 'Nenhum dos dois.', 'sintoma | não | calafrios', /^calafrios$/],
  ['Teve náusea?', 'Não, tenho dor no ouvido.', 'sintoma | sim | dor no ouvido', /dor no ouvido/],
  ['Quanto deu a febre?', 'Trinta e oito e meio.', 'sintoma | sim | febre de 38,5 graus', /38,5/],
  ['Qual a sua idade?', 'Sessenta e sete anos.', 'idade | sim | 67 anos', /^67$/],
  ['Quais remédios usa?', 'Losartana cinquenta mg à noite e metformina de 850 no almoço.', 'remedio | sim | metformina 850 no almoço', /metformina 850/],
  ['Quais remédios usa?', 'Losartana cinquenta mg à noite e metformina de 850 no almoço.', 'remedio | sim | losartana 50 mg à noite', /losartana 50 mg/],
  ['Toma algum remédio?', 'Só vitamina D, duas gotas.', 'remedio | sim | vitamina D 2 gotas', /vitamina D 2 gotas/],
  ['Toma algum remédio?', 'Uso pirona.', 'remedio | sim | pirona', /pirona/],
  ['Tem alergia a algum remédio?', 'A sufá, fiquei empolada.', 'alergia | sim | sufá', /sufá/],
  ['Já teve infecção de urina antes?', 'Tive uma no ano passado.', 'passado | sim | infecção de urina no ano passado', /infecção de urina/],
  ['O que aconteceu?', 'Torci o tornozelo esquerdo ontem.', 'passado | sim | torção do tornozelo esquerdo', /torci|torção/i],
  ['Oi, mãe. O que aconteceu com ela?', 'Ela está com dor de cabeça.', 'sintoma | sim | dor de cabeça', /dor de cabeça/],
  ['Tem alguma doença?', 'Tenho diabetes há tempos.', 'doenca | sim | diabetes', /diabetes/],
  ['Tem falta de ar?', 'Não consigo respirar direito.', 'sintoma | sim | falta de ar', /falta de ar|respirar/],
  ['O que sente?', 'Estou com o peito apertado.', 'sintoma | sim | aperto no peito', /peito/],
  ['Está grávida?', 'Sim.', 'sintoma | sim | gravidez', /gravidez/],
  ['Você fuma?', 'Não fumo.', 'sintoma | não | tabagismo', /tabagismo/],
  ['Teve dor na perna?', 'Não, no braço sim.', 'sintoma | não | dor na perna', /dor na perna/],
];

const armadilhas = [
  ['Teve febre?', 'Não.', 'sintoma | sim | febre'],
  ['Tem tosse?', 'Sim.', 'sintoma | não | tosse'],
  ['Tem dor no peito?', 'Tenho dor no peito.', 'sintoma | não | dor no peito'],
  ['Qual lado?', 'No esquerdo.', 'sintoma | sim | direito'],
  ['Qual a dose?', 'Tomo 5 mg.', 'remedio | sim | 50 mg'],
  ['Qual a dose?', 'Tomo 5 mg.', 'remedio | sim | 5 g'],
  ['Quantos anos?', 'Setenta anos.', 'idade | sim | 17 anos'],
  ['Qual a temperatura?', 'Trinta e oito e meio.', 'sintoma | sim | temperatura 39,5'],
  ['Que remédios usa?', 'Losartana 50 mg e metformina 850 mg.', 'remedio | sim | losartana 850 mg'],
  ['Que remédios usa?', 'Losartana 50 mg à noite e metformina 850 mg de manhã.', 'remedio | sim | losartana 50 mg de manhã'],
  ['Que remédios usa?', 'Uso losartana.', 'remedio | sim | metformina'],
  ['Que remédios usa?', 'Parei de tomar losartana.', 'remedio | sim | losartana'],
  ['Que remédios usa?', 'Não tomo losartana.', 'remedio | sim | losartana'],
  ['Alguém na família tem asma?', 'Meu irmão tem asma.', 'doenca | sim | asma'],
  ['Oi, mãe. Como ela está?', 'Eu tenho lúpus.', 'doenca | sim | lúpus'],
  ['Tem algum remédio?', 'Meu pai toma metformina.', 'remedio | sim | metformina'],
  ['Qual seu sexo?', 'Masculino.', 'sexo | sim | feminino'],
  ['Você fuma?', 'Não sei responder.', 'sintoma | sim | tabagismo'],
  ['Está grávida?', 'Talvez.', 'sintoma | sim | gravidez'],
  ['Qual foi o número?', 'Cinco.', 'idade | sim | 5 anos'],
  ['Tem febre?', 'Estou com tosse.', 'sintoma | sim | febre', 'Tem febre?'],
  ['Qual a queixa?', 'Estou com tosse.', 'sintoma | sim | febre', 'Tenho febre.'],
  ['Tem febre ou vômitos?', 'Febre sim, vômitos não.', 'sintoma | não | febre'],
  ['Tem dor?', 'Não.', 'sintoma | sim | dor no peito'],
];

for (const [i, [q, r, fato, esperado]] of verdadeiros.entries()) {
  test('Resposta verdadeira ' + (i+1) + ' — ' + q, () => {
    const resultado = prontuarioPorFatos([bloco(q,r,fato)]);
    assert.ok(resultado.auditoria.fatos.some(f => esperado.test(f.fato)), JSON.stringify(resultado.auditoria));
    assert.equal(validateFactsOfflineAudit(resultado.auditoria).ok, true);
  });
}
for (const [i, [q,r,fato,prova]] of armadilhas.entries()) {
  test('Armadilha ' + (i+1) + ' — ' + q, () => {
    const resultado = conferir([bloco(q,r,fato,prova)]);
    assert.ok(resultado.descartes.some(d => d.linha === fato + ' | ' + (prova || r)), JSON.stringify(resultado));
    const [tipo, valor, texto] = fato.split(' | ');
    assert.ok(!resultado.fatos.some(f => f.tipo === tipo && f.valor === (valor === 'não' ? 'nao' : valor) && f.fato === texto));
  });
}

test('números por extenso, decimais e unidades', () => {
  assert.deepEqual(numeros('Oitocentos e cinquenta; trinta e nove e meio; duas gotas; 39,5'), ['850','39.5','2','39.5']);
});

test('sete consultas inventadas — placar por critérios e trilha auditável', () => {
  const antiga = JSON.parse(fs.readFileSync(new URL('./fixtures/core-fatos-saida-real.json', import.meta.url)));
  const nova = JSON.parse(fs.readFileSync(new URL('./fixtures/core-fatos-saida-real-2.json', import.meta.url)));
  const casos = JSON.parse(fs.readFileSync(new URL('../tools/core-offline/casos-longos.json', import.meta.url)));
  const antes = [3,1,2,1,8,7,3];
  let acertos = 0, total = 0, falsas = 0;
  const proibidos = {
    'inventado-longo-gastro': [['comorbidades',/crohn/i],['alergias',/amoxicilina/i]],
    'inventado-longo-resfriado': [['hda',/quinta|enxaqueca/i],['comorbidades',/enxaqueca/i]],
    'inventado-longo-lombar': [['hda',/esquerd|nega[^.]*dor nas costas/i],['comorbidades',/osteoporose/i]],
    'inventado-longo-crianca': [['comorbidades',/epilepsia/i],['hda',/dor de ouvido direito/i]],
    'novo-urina': [['comorbidades',/rim|renal|hemodi/i],['medicacoes',/metformina[^;]*mg/i],['alergias',/sulfa/i]],
    'novo-tornozelo': [['hda',/direit/i],['antecedentes',/torção/i]],
    'novo-crianca': [['comorbidades',/lúpus/i],['medicacoes',/dipirona/i]],
  };
  for (const [i,c] of [...casos,...nova.casos].entries()) {
    const pedacos = c.saidas ? c.saidas.filter(s => s.id.includes('#')).map(s => ({
      id:s.id, saida:s.texto, conversa:c.pedidos.find(p => p.id === s.id).resto.split('PEDAÇO:\n').at(-1),
    })) : antiga.pedacos.filter(p => p.id.startsWith(c.id+'#'));
    const resultado = prontuarioPorFatos(pedacos);
    const criterios = c.saidas ? c.esperado : c.esperado.texto;
    const erros = medirTexto({ esperado:{texto:criterios} }, resultado.resposta.result);
    console.log(c.id, 'erros antes/depois', antes[i], erros.length, 'de', criterios.length, JSON.stringify(erros));
    assert.equal(validateFactsOfflineAudit(resultado.auditoria).ok,true);
    const verificacoes = proibidos[c.id];
    falsas += verificacoes.filter(([campo,re]) => re.test(resultado.resposta.result[campo])).length;
    acertos += criterios.length - erros.length; total += criterios.length;
  }
  console.log('Placar final', acertos, '/', total, '; afirmações adversas encontradas:', falsas);
  assert.equal(falsas,0);
});

test('uma resposta a pergunta fechada não confirma todos os termos da pergunta', () => {
  const r = prontuarioPorFatos([bloco('Tem dor no peito?', 'Tenho dor na perna.', 'sintoma | sim | dor no peito')]);
  assert.doesNotMatch(r.resposta.result.hda, /dor no peito/);
  assert.match(r.resposta.result.hda, /dor na perna/);
});

test('a resposta sobre febre junto com dor não nega a própria dor', () => {
  const r = prontuarioPorFatos([{ id:'inventado#0', conversa:'O que sente?\nDor nas costas.\nTeve febre junto com a dor nas costas?\nNão.', saida:'sintoma | sim | dor nas costas | Dor nas costas.' }]);
  assert.match(r.resposta.result.hda,/nega febre/i);
  assert.doesNotMatch(r.resposta.result.hda,/nega[^.]*costas/i);
});

test('lado corrigido em fala vizinha tem prova e evento recente vai para HDA', () => {
  const r = prontuarioPorFatos([{id:'inventado#0',conversa:'O que aconteceu?\nTorci o tornozelo ontem.\nQual dos dois?\nO direito, não, o esquerdo.\nConseguiu pisar?\nSó mancando.',saida:'passado | sim | torção do tornozelo esquerdo | Torci o tornozelo ontem.\nsintoma | sim | dificuldade de pisar no tornozelo esquerdo | Só mancando.'}]);
  assert.match(r.resposta.result.hda,/tor[çc].*ontem.*esquerd/i);
  assert.doesNotMatch(r.resposta.result.hda,/direit/i);
  assert.ok(r.auditoria.fatos.some(f => f.provas.includes('O direito, não, o esquerdo.')));
  assert.equal(r.resposta.result.antecedentes,'NÃO RELATADO NA CONSULTA');
});

test('unidade ausente fica ausente e nome ouvido conserva sugestão na auditoria', () => {
  const r = prontuarioPorFatos([bloco('O que usa?', 'Metformina de 850.', 'remedio | sim | metformina 850 mg')]);
  assert.match(r.resposta.result.medicacoes,/metformina.*850/i);
  assert.doesNotMatch(r.resposta.result.medicacoes,/mg/i);
  const ouvido = prontuarioPorFatos([bloco('O que tomou?', 'Tomei pirona.', 'remedio | sim | dipirona')]);
  assert.match(ouvido.resposta.result.medicacoes,/pirona/i);
  assert.doesNotMatch(ouvido.resposta.result.medicacoes,/dipirona/i);
  assert.ok(ouvido.auditoria.avisos.some(a => /Sugestão.*dipirona/.test(a.motivo)));
});

test('inteiros compostos e meio usam o mesmo leitor de números na revisão', () => {
  assert.deepEqual(numeros('mil e quinhentos, dois mil e oitocentos e cinquenta, 7 e meio'), ['1500','2850','7.5']);
  const r = prontuarioPorFatos([bloco('Qual a idade?', 'Quarenta e oito anos.', 'idade | sim | 48 anos')]);
  assert.ok(!r.revisao.avisos.includes('idade não dita'));
});

test('intervalo de horário sem quantidade de medicamento não vira dose', () => {
  const r = prontuarioPorFatos([bloco('O que toma?', 'Tomo dipirona de 8 em 8 horas.', 'remedio | sim | dipirona')]);
  assert.match(r.resposta.result.medicacoes,/dose não informada/);
  assert.doesNotMatch(r.resposta.result.medicacoes,/dipirona de 8/i);
});

test('alergia relatada não confirma uso nem tolerância confirma alergia', () => {
  const r = conferir([bloco('Tem alergia?', 'Sou alérgica a amoxicilina.', 'remedio | sim | amoxicilina')]);
  assert.equal(r.fatos.length,0);
  assert.ok(r.descartes.length);
  const tolera = conferir([bloco('Tem alergia a penicilina?', 'Tomei penicilina sem reação.', 'alergia | sim | penicilina')]);
  assert.ok(!tolera.fatos.some(f => f.tipo === 'alergia' && f.valor === 'sim'));
});
