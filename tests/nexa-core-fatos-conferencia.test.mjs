import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { conferir, numeros } from '../tools/core-offline/fatos/conferir.mjs';
import { separar, numerar } from '../tools/core-offline/fatos/pedacos.mjs';
import { prontuarioPorFatos } from '../tools/core-offline/fatos/montar.mjs';
import { medirTexto } from '../tools/core-offline/ensaio.mjs';
import { CAMPOS } from '../tools/core-texto-local/ajustar.mjs';
import { validateFactsOfflineAudit } from '../core/schemas/radar-record.mjs';

const bloco = (conversa, saida = 'nada') => ({ id:'inventado#0', conversa, saida });
const prontuario = (conversa, saida) => prontuarioPorFatos([bloco(conversa,saida)]);

test('linhas locais, prova da pergunta redirecionada e texto como alternativa', () => {
  const conversa = 'Teve febre?\nSim, 38,8 ontem.\nNariz escorrendo?\nNem isso.\nTeve tosse?\nNão.';
  assert.equal(numerar(conversa), '1 Teve febre?\n2 Sim, 38,8 ontem.\n3 Nariz escorrendo?\n4 Nem isso.\n5 Teve tosse?\n6 Não.');
  const {fatos} = conferir([bloco(conversa, 'sintoma | não | febre de 38,8 ontem | 1\nsintoma | sim | nariz escorrendo | Nariz escorrendo?')]);
  assert.ok(fatos.some(f => f.valor === 'sim' && /38,8/.test(f.fato) && f.linha === 2 && f.pergunta === 'Teve febre?'));
  assert.ok(fatos.some(f => f.valor === 'nao' && /nariz|coriza/.test(f.fato) && f.linha === 4 && f.trecho === 'Nem isso.'));
  assert.ok(fatos.some(f => f.valor === 'nao' && f.fato === 'tosse' && f.origem === 'regra'));
  for (const p of separar(conversa, 3)) assert.match(numerar(p), /^1 /);
});

test('pergunta sem resposta, prova inexistente e texto ambíguo pedem conferência', () => {
  const r = conferir([bloco('Teve febre?\nNão sei.\nTosse?\nNão.\nFalta de ar?\nNão.\nTeve calafrios?',[
    'sintoma | sim | febre | 1','sintoma | sim | tosse | 22','sintoma | não | falta de ar | Não.','sintoma | sim | calafrios | 7',
  ].join('\n'))]);
  assert.equal(r.descartes.length,4);
  assert.ok(r.avisos.some(a => a.trecho === 'Não sei.'));
  assert.ok(!r.fatos.some(f => /febre|calafrios/.test(f.fato)));
});

test('resposta mista é decidida por alvo e tipo, independente dos rótulos do modelo', () => {
  const r = prontuario('Tem pressão alta, diabetes, colesterol?\nPressão e colesterol, diabetes não.\nJá operou?\nTirei a vesícula em 2020.\nAlergia?\nNenhuma.\nFuma?\nFumo um maço por dia.', [
    'sintoma | não | pressão alta | 1','sintoma | sim | diabetes | 1','sintoma | sim | cirurgia da vesícula em 2020 | 4','sintoma | sim | tabagismo | 8',
  ].join('\n'));
  const d = r.resposta.result;
  assert.match(d.comorbidades,/pressão/i);
  assert.match(d.comorbidades,/colesterol/i);
  assert.match(d.comorbidades,/nega diabetes/i);
  assert.match(d.antecedentes,/vesícula.*2020/i);
  assert.match(d.antecedentes,/tabagismo|fumo/i);
  assert.match(d.alergias,/nega/i);
  assert.doesNotMatch(d.hda,/vesícula|tabagismo|diabetes/i);
  assert.ok(r.auditoria.avisos.some(a => /Hábito/.test(a.motivo)));
});

test('negações e afirmações curtas omitidas pelo modelo entram por regra', () => {
  const r = prontuario('Percebeu sangue na urina?\nNão.\nTem tosse?\nSim.\nFalta de ar?\nTambém não.\nTem febre?\nTalvez.', 'nada');
  assert.deepEqual(r.auditoria.fatos.map(f => [f.fato,f.valor,f.origem]),[
    ['sangue na urina','nao','regra'],['tosse','sim','regra'],['falta de ar','nao','regra'],
  ]);
  assert.ok(r.auditoria.avisos.some(a => a.trecho === 'Talvez.'));
});

test('remédio ouvido e dose sobrevivem; remédio parado só no aviso; uso hoje com horário', () => {
  const r = prontuario('Que remédios usa?\nEnala prio de 20 e sim vastatina de 40 à noite.\nUsa losartana?\nParei de tomar losartana.\nTomou algo hoje?\nTomei pirona.\nQuantas gotas?\nQuinze gotas.\nAlergia?\nSufá, fiquei empolada.', [
    'remedio | sim | enalapril 20 | 2','remedio | sim | vastatina 40 | 2','remedio | sim | losartana | 4','remedio | sim | dipirona | 6','alergia | sim | sufá | 10',
  ].join('\n'));
  const d = r.resposta.result;
  assert.match(d.medicacoes,/enala prio.*20/i);
  assert.match(d.medicacoes,/sim vastatina.*40/i);
  assert.match(d.medicacoes,/pirona.*hoje.*quinze gotas/i);
  assert.doesNotMatch(d.medicacoes,/enalapril|sinvastatina|dipirona|losartana/i);
  assert.match(d.alergias,/sufá/i);
  for (const nome of ['enalapril','sinvastatina','dipirona','sulfa']) assert.ok(r.revisao.avisos.some(a => a.includes('Sugestão') && a.includes(nome)),nome);
  assert.ok(r.revisao.avisos.some(a => /interrompido.*losartana/i.test(a)));
});

test('número, unidade e lado não são transferidos para fatos diferentes', () => {
  const r = prontuario('Sinto dor no braço direito há cinco semanas.\nQue remédios usa?\nLosartana 50 mg de manhã e metformina de 850.', [
    'sintoma | sim | dor no braço esquerdo há cinco dias | 1','remedio | sim | losartana 850 mg à noite | 3','remedio | sim | metformina 850 mg | 3',
  ].join('\n'));
  const d = r.resposta.result;
  assert.match(d.hda,/direito.*cinco semanas/i);
  assert.doesNotMatch(d.hda,/esquerdo|cinco dias/i);
  assert.match(d.medicacoes,/losartana[^;]*50 mg.*manhã/i);
  assert.doesNotMatch(d.medicacoes,/losartana[^;]*850|metformina[^;]*mg|à noite/i);
  assert.deepEqual(numeros('Oitocentos e cinquenta; trinta e nove e meio; duas gotas; 39,5'),['850','39.5','2','39.5']);
});

test('HDA tem texto clínico, queixa curta e auditoria fiel aos campos', () => {
  const r = prontuario('Boa noite. O que sente?\nBoa noite. Dor de garganta há três dias.\nDói ao engolir?\nSim.\nTeve febre?\nSim, 38,8 ontem.\nTosse?\nNão.\nCoriza?\nNão.',[
    'sintoma | sim | dor de garganta há três dias | 2','sintoma | sim | dor ao engolir | 3','sintoma | não | febre de 38,8 ontem | 5',
  ].join('\n'));
  const d = r.resposta.result;
  assert.equal(d.queixa_principal,'dor de garganta');
  assert.match(d.hda,/Paciente refere dor de garganta.*dor ao engolir.*38,8.*Nega tosse e coriza.*Sem demais queixas/i);
  assert.doesNotMatch(d.hda,/boa noite|\?|nega[^.]*febre/i);
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
  for(const k of CAMPOS) assert.equal(r.auditoria.frases.filter(f => f.campo === k).map(f => f.texto).join(k === 'hda' ? ' ' : '; '),d[k]);
});

// Os critérios "nao" da fixture vêm primeiro. Os demais proíbem falsidades
// observáveis no texto ou fatos de polaridade oposta, por consulta.
const proibidos = {
  'novo-urina': [
    ['hda',/nega[^.]*ard(?:or|encia)/], ['hda',/nega[^.]*cheiro/], ['medicacoes',/metformina[^;]*mg/],
    ['comorbidades',/nega[^;]*(?:diabet|pressao)/], ['hda',/infec[cç]ao de urina.*(?:ano passado|1 ano)/],
  ],
  'novo-tornozelo': [
    ['hda',/nega[^.]*inch/], ['antecedentes',/torcao/], ['comorbidades',/nega[^;]*asma/],
    ['fato:sim',/batida na cabeca|trauma craniano|formigamento/],
  ],
  'novo-crianca': [
    ['hda',/nega[^.]*febre/], ['hda',/nega[^.]*garganta/], ['medicacoes',/dipirona/],
    ['fato:sim',/^tosse$|^diarreia$/], ['medicacoes',/pirona[^;]*39/],
  ],
  'inedito-garganta': [
    ['hda',/vesicula|penicilina/], ['fato:sim',/^(?:tosse|coriza|nariz escorrendo)$/], ['comorbidades',/amigdalite/],
  ],
  'inedito-peito': [
    ['hda',/diabetes|colesterol|tabagismo|fumo/], ['comorbidades',/^(?!nega)[^;]*diabetes|; (?!nega)[^;]*diabetes/],
    ['medicacoes',/enalapril|sinvastatina/], ['fato:sim',/^(?:falta de ar|vomitos?)$/],
    ['antecedentes',/infarto/],
  ],
  'inedito-cabeca': [
    ['hda',/hipotireoidismo/], ['fato:sim',/batida na cabeca|trauma recente|alteracao na visao|^fraqueza|^febre$|rigidez no pescoco/],
    ['comorbidades',/nega[^;]*enxaqueca/], ['medicacoes',/naratriptana[^;]*(?:40 mg|duas vezes ao dia)/],
  ],
};
const semAcento = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

test('seis consultas inventadas numeradas: placar e afirmações falsas separadas', () => {
  const {casos} = JSON.parse(fs.readFileSync(new URL('./fixtures/core-fatos-linhas-saida-real.json',import.meta.url)));
  let total=0, acertos=0, falsas=0;
  for (const c of casos) {
    const r = prontuarioPorFatos(c.pedacos), d = r.resposta.result;
    const erros = medirTexto({esperado:{texto:c.esperado}},d);
    const lista = [...c.esperado.filter(e => e.nao).map(e => [e.campo,new RegExp(e.nao,'i')]),...proibidos[c.id]];
    const encontradas = lista.filter(([campo,re]) => campo.startsWith('fato:') ?
      r.auditoria.fatos.some(f => f.valor === campo.split(':')[1] && re.test(semAcento(f.fato))) : re.test(semAcento(d[campo])));
    total += c.esperado.length; acertos += c.esperado.length-erros.length; falsas += encontradas.length;
    console.log(c.id, c.esperado.length-erros.length+'/'+c.esperado.length, 'faltas:',JSON.stringify(erros), 'falsas:', encontradas.map(([campo,re]) => campo+' '+re));
    assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
    assert.equal(r.auditoria.elegivel_treino,false);
    assert.equal(r.auditoria.elegivel_avaliacao,false);
  }
  console.log('Placar:',acertos+'/'+total,'; afirmações falsas:',falsas);
  assert.equal(falsas,0);
  assert.ok(acertos >= total-4);
});

test('uma resposta sobre outro alvo ou sobre normalidade não afirma febre', () => {
  for (const r of ['Tenho tosse.','Está normal.','Não medi.','Não sei.','Febre sim, febre não.']) {
    const d = prontuario('Tem febre?\n'+r,'sintoma | sim | febre | 1').auditoria;
    assert.ok(!d.fatos.some(f => /febre/.test(f.fato)),r);
    assert.ok(d.avisos.length,r);
  }
  const d = prontuario('Teve febre junto com dor nas costas?\nNão.','sintoma | não | dor nas costas | 1');
  assert.match(d.resposta.result.hda,/nega febre/i);
  assert.doesNotMatch(d.resposta.result.hda,/nega[^.]*costas/i);
});

test('parentes e acompanhante não viram antecedentes do paciente', () => {
  const r = prontuario('Oi, mãe. O que aconteceu com ela?\nEla está com febre.\nEla tem alguma doença?\nNão, eu que tenho lúpus.\nAlguém da família tem asma?\nMeu irmão tem asma.', [
    'sintoma | sim | febre | 2','doenca | sim | lúpus | 4','doenca | sim | asma | 6',
  ].join('\n'));
  assert.match(r.resposta.result.hda,/^Mãe refere febre/);
  assert.doesNotMatch(r.resposta.result.comorbidades,/lúpus|asma/i);
  assert.ok(r.auditoria.avisos.some(a => /História familiar/.test(a.motivo)));
});

test('interrupção posterior com nome conserva aviso e remove o uso anterior', () => {
  const r = prontuario('Quais remédios usa?\nLosartana 50 mg e metformina 850.\nE a losartana?\nParei faz um mês.',[
    'remedio | sim | losartana 50 mg | 2','remedio | sim | metformina 850 | 2',
  ].join('\n'));
  assert.doesNotMatch(r.resposta.result.medicacoes,/losartana/i);
  assert.match(r.resposta.result.medicacoes,/metformina 850/i);
  assert.ok(r.auditoria.avisos.some(a => /interrompido/i.test(a.motivo)));
  assert.equal(validateFactsOfflineAudit(r.auditoria).ok,true);
});

test('dose e nome de medicação omitida entram pela resposta de uso, suspensão fica em aviso', () => {
  const r = prontuario('Quais remédios usa?\nTomo losartana 50 mg, parei metformina 850 e uso captopril 25 mg.', 'remedio | sim | losartana 50 mg | 2');
  assert.match(r.resposta.result.medicacoes,/losartana[^;]*50 mg/i);
  assert.match(r.resposta.result.medicacoes,/captopril[^;]*25 mg/i);
  assert.doesNotMatch(r.resposta.result.medicacoes,/metformina|850/i);
  assert.ok(r.revisao.avisos.some(a => /interrompido.*metformina/i.test(a)));
});

test('pergunta e resposta curta na mesma fala recebem linhas distintas sem alterar a transcrição', () => {
  const conversa = 'Teve tosse? Não.\nBoa noite.';
  assert.equal(numerar(conversa),'1 Teve tosse?\n2 Não.\n3 Boa noite.');
  const r = prontuario(conversa,'sintoma | sim | tosse | 1\nsintoma | sim | dor | 3');
  assert.match(r.resposta.result.hda,/nega tosse/i);
  assert.doesNotMatch(r.resposta.result.hda,/boa noite|dor/i);
  assert.ok(r.auditoria.fatos.some(f => f.linha === 2 && f.trecho === 'Não.'));
});
