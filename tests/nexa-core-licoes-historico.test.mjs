import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  compararHistorico, prepararHistorico, conversaContemFatos, gerarDoHistorico,
  fonteDaConta, fonteInventada, HISTORICO_REAL_LIGADO, PROCEDENCIA,
} from '../tools/core-licoes/historico.mjs';
import { criarGuarda, impressao } from '../tools/core-licoes/guarda.mjs';
import { registroDaDecisao } from '../tools/core-licoes/servidor.mjs';
import { criarGeradorLocal } from '../tools/core-licoes/modelo.mjs';
import { conversaFiel, gerarConversasFalsas } from './helpers/core-licoes-historico.mjs';

const registro = (antes, depois) => ({ fields: { hda: depois }, processing_meta: { originalNexaFields: { hda: antes } } });
const sinal = () => new AbortController().signal;

test('comparação pura: cada tipo de erro, negativa trocada e pontuação numérica', () => {
  const pares = [
    ['', 'Tosse', 'faltou'],
    ['Tosse', 'Tosse com catarro', 'faltou'],
    ['Tosse com catarro', 'Tosse', 'sobrou'],
    ['Tosse', '', 'sobrou'],
    ['Enalapril 25 mg', 'Enalapril 2,5 mg', 'trocou número/dose'],
    ['Enalapril 2 mg', 'Enalapril 2 ml', 'trocou número/dose'],
    ['Pressão 12/8', 'Pressão 128', 'trocou número/dose'],
    ['Dor à direita', 'Dor à esquerda', 'trocou lado'],
    ['Refere febre', 'Nega febre', 'trocou negativa'],
    ['Nega febre', 'Refere febre', 'trocou negativa'],
    ['Nega febre, refere tosse', 'Refere febre, nega tosse', 'trocou negativa'],
    ['Melhora ao caminhar', 'Piora ao caminhar', 'outro'],
  ];
  const registros = pares.map(([a, b]) => registro(a, b));
  const antes = structuredClone(registros);
  assert.deepEqual(compararHistorico(registros), pares.map(([, , tipo]) => [{ campo: 'hda', tipo }]));
  assert.deepEqual(registros, antes);
  assert.deepEqual(compararHistorico([
    registro('2,5 mg', '2.5 MG.'), registro('Tosse, febre.', ' tosse febre! '),
    { fields: { hda: 'Tosse' } }, { ...registro('A', 'B'), processing_meta: { sem_ia: true, originalNexaFields: { hda: 'A' } } },
  ]), [[], []]);
  const manual = registro('Tosse', 'Tosse');
  manual.fields.exame_fisico = 'Campo escrito pelo médico';
  manual.fields.conduta = 'Outro campo escrito pelo médico';
  assert.deepEqual(compararHistorico([manual]), [[]]);
});

test('combina duas consultas da mesma dificuldade e transforma idade, lado e duração em todos os campos, sem alterar a dose', async () => {
  const registros = await fonteInventada();
  const antes = structuredClone(registros);
  const { candidatos, recusados } = prepararHistorico(registros);
  assert.equal(recusados, 0);
  assert.equal(candidatos.length, 2);
  const { prontuario, contagem_por_tipo } = candidatos[0];
  assert.equal(prontuario.queixa_principal, 'Dor no punho esquerdo');
  assert.equal(prontuario.hda, 'Dor no punho esquerdo há 6 dias. Piora ao dobrar. Nega febre. Paciente de 43 anos.');
  assert.equal(prontuario.antecedentes, 'Fratura no antebraço esquerdo há 8 anos');
  assert.equal(prontuario.meta_idade_anos, '43');
  assert.equal(prontuario.medicacoes, 'Enalapril 2,5 mg');
  assert.equal(contagem_por_tipo.outro, 1);
  assert.deepEqual(registros, antes);
  // Mesma duração escrita por extenso em outro campo recebe o mesmo valor.
  registros[1].fields.antecedentes = 'Fratura no antebraço direito há três dias';
  registros[1].processing_meta.originalNexaFields.antecedentes = registros[1].fields.antecedentes;
  assert.match(prepararHistorico(registros).candidatos[0].prontuario.antecedentes, /esquerdo há 6 dias/);
  for (const r of registros) {
    for (const campos of [r.fields, r.processing_meta.originalNexaFields]) {
      delete campos.meta_idade_anos;
      delete campos.meta_sexo;
    }
  }
  const semMeta = prepararHistorico(registros).candidatos[0].prontuario;
  assert.equal(semMeta.meta_idade_anos, '');
  assert.equal(semMeta.meta_sexo, 'INDETERMINADO');
  assert.match(semMeta.hda, /43 anos/);
});

test('suspeita em qualquer campo do final ou do original recusa a consulta inteira', async () => {
  for (const lado of ['final', 'original']) {
    const registros = await fonteInventada();
    const campos = lado === 'final' ? registros[0].fields : registros[0].processing_meta.originalNexaFields;
    campos.exame_fisico = 'Paciente Maria (nome inventado para testar)';
    assert.deepEqual(prepararHistorico(registros), { candidatos: [], recusados: 2 });
  }
});

test('recusa sem combinação de consultas distintas e compatíveis', async () => {
  const registros = await fonteInventada();
  assert.deepEqual(prepararHistorico(registros.slice(0, 1)), { candidatos: [], recusados: 1 });
  const duplicada = structuredClone(registros);
  duplicada[1].id = duplicada[0].id;
  assert.deepEqual(prepararHistorico(duplicada), { candidatos: [], recusados: 2 });
  registros[1].processing_meta.originalNexaFields.hda = registros[1].fields.hda.replace('5 dias', '2 dias');
  assert.deepEqual(prepararHistorico(registros), { candidatos: [], recusados: 2 });
  const resultado = await gerarDoHistorico({ fonte: async () => registros, gerar: () => assert.fail('Não deve chamar o modelo'), quantidade: 2, signal: sinal() });
  assert.deepEqual(resultado, { prontos: [], recusados: 2 });
});

test('conversa deve trazer dose com o remédio, número, lado, alergia, negativa e piora', async () => {
  const { candidatos: [{ prontuario }] } = prepararHistorico(await fonteInventada());
  const conversa = conversaFiel(prontuario);
  assert.equal(conversaContemFatos(prontuario, conversa), true);
  for (const [de, para] of [
    ['Enalapril 2,5 mg', 'Enalapril'], ['Enalapril 2,5 mg', 'Outro 2,5 mg'], ['2,5 mg', '25 mg'],
    ['há 6 dias', 'há dias'], ['punho esquerdo', 'punho direito'], ['antebraço esquerdo', 'antebraço'],
    ['Dipirona (coceira)', 'Dipirona'], ['Tenho alergia a Dipirona (coceira)', 'Tomo Dipirona (coceira)'],
    ['Nega febre', 'Tenho febre'], ['Nega febre', ''], ['Nega febre.', 'Nega febre?'], ['Piora ao dobrar', 'Melhora ao dobrar'],
  ]) {
    assert.equal(conversaContemFatos(prontuario, conversa.replaceAll(de, para)), false, de + ' → ' + para);
  }
  for (const extra of ['Tenho febre.', 'Tomo outro remédio 2,5 mg.', 'Tenho alergia a iodo.', 'Dor no punho direito.', 'Tenho 6 anos.', 'Melhora ao dobrar.']) {
    assert.equal(conversaContemFatos(prontuario, conversa + '\nPACIENTE: ' + extra), false, extra);
  }
  const gerar = async ({ fatos }) => ({ casos: [
    { conversa: conversaFiel(fatos[0]).replace('2,5 mg', '') },
    { conversa: conversaFiel(fatos[1]), prontuario: fatos[1] },
  ] });
  assert.deepEqual(await gerarDoHistorico({ fonte: fonteInventada, gerar, quantidade: 2, signal: sinal() }), { prontos: [], recusados: 2 });
});

test('fluxo inventado: só fatos transformados ao modelo e só casos novos na guarda; erros não vazam origem', async t => {
  const registros = await fonteInventada();
  const recusada = structuredClone(registros[0]);
  recusada.id = 'consulta-inventada-recusada';
  recusada.fields.exame_fisico = 'Rua Inventada, 123. SEGREDO FICTICIO';
  registros.push(recusada);
  const segredos = ['consulta-inventada-a', 'consulta-inventada-b', recusada.id, '2000-01-01T00:00:00Z',
    '2000-01-02T00:00:00Z', 'Melhora ao dobrar', 'Melhora ao estender', 'Dor no punho direito há 3 dias', 'SEGREDO FICTICIO'];
  const verificar = texto => { for (const segredo of segredos) assert.ok(!texto.includes(segredo)); };
  const resultado = await gerarDoHistorico({ fonte: async () => registros, quantidade: 2, signal: sinal(), gerar: async pedido => {
    assert.deepEqual(Object.keys(pedido).sort(), ['fatos', 'quantidade', 'signal']);
    verificar(JSON.stringify(pedido.fatos));
    return gerarConversasFalsas(pedido);
  } });
  assert.equal(resultado.recusados, 1);
  assert.equal(resultado.prontos.length, 2);
  verificar(JSON.stringify(resultado));
  // O mesmo construtor de decisão e a mesma guarda usados pelo servidor.
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-historico-inventado-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const guarda = criarGuarda(pasta);
  await assert.rejects(stat(guarda.arquivo), { code: 'ENOENT' });
  const atual = { ...resultado.prontos[0], id: randomUUID() };
  const decidido = registroDaDecisao(atual, { tipo: PROCEDENCIA }, { acao: 'aprovar', caso: atual.sugerido });
  guarda.acrescentar(decidido);
  const bytes = await readFile(guarda.arquivo, 'utf8');
  verificar(bytes);
  const salvo = JSON.parse(bytes);
  const { impressao_sha256, ...corpo } = salvo;
  assert.equal(impressao_sha256, impressao(corpo));
  assert.deepEqual(salvo.origem, { tipo: PROCEDENCIA, contagem_por_tipo: atual.contagem_por_tipo });
  assert.equal(salvo.versoes[0].origem, 'historico_transformado');
  assert.deepEqual(salvo.versoes[0].caso.prontuario, atual.sugerido.prontuario);
  assert.equal(salvo.elegivel_treino, false);
  assert.equal(salvo.elegivel_avaliacao, false);
  assert.equal(salvo.elegivel_prova, false);
  for (const falha of [
    { fonte: async () => { throw new Error(segredos.join(' ')); }, gerar: gerarConversasFalsas },
    { fonte: fonteInventada, gerar: async () => { throw new Error(segredos.join(' ')); } },
  ]) {
    await assert.rejects(gerarDoHistorico({ ...falha, quantidade: 2, signal: sinal() }), erro => {
      verificar(erro.message);
      assert.match(erro.message, /Não foi possível/);
      return true;
    });
  }
  assert.equal(await readFile(guarda.arquivo, 'utf8'), bytes);
});

test('fonte da conta fica sempre desligada, mesmo com argumentos', async () => {
  assert.equal(HISTORICO_REAL_LIGADO, false);
  await assert.rejects(fonteDaConta({ ligado: true, token: 'ficticio' }), { message: 'Leitura do histórico real desligada' });
});

test('adaptador do modelo local envia apenas os fatos transformados e pede somente conversa', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-historico-modelo-falso-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const executavel = join(pasta, 'python-falso');
  await writeFile(join(pasta, 'config.json'), '{}');
  await writeFile(join(pasta, 'modelo-falso.cjs'), `
    const assert = require('node:assert/strict');
    const p = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    assert.deepEqual(Object.keys(p).sort(), ['fatos', 'instrucao', 'quantidade']);
    assert.equal(p.quantidade, 1);
    assert.equal(p.fatos[0].meta_idade_anos, '43');
    assert.equal(p.fatos[0].medicacoes, 'Enalapril 2,5 mg');
    assert.match(p.instrucao, /somente uma conversa/);
    assert.doesNotMatch(JSON.stringify(p.fatos), /consulta-inventada-|Melhora ao|punho direito/);
    assert.equal(process.env.HF_HUB_OFFLINE, '1');
    console.log(JSON.stringify({ casos: [{ conversa: 'MÉDICO: Tudo bem?\\nPACIENTE: Sim.' }], versao: 'falso', mlx_lm: 'falso', config_sha256: '0'.repeat(64) }));
  `);
  await writeFile(executavel, '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/modelo-falso.cjs"\n', { mode: 0o700 });
  const { candidatos: [{ prontuario }] } = prepararHistorico(await fonteInventada(), 1);
  const gerar = criarGeradorLocal({ python: executavel, modelo: pasta });
  const resposta = await gerar({ fatos: [prontuario], quantidade: 1, signal: sinal() });
  assert.deepEqual(resposta.casos, [{ conversa: 'MÉDICO: Tudo bem?\nPACIENTE: Sim.' }]);
});
