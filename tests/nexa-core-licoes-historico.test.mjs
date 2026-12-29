import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  compararHistorico, prepararHistorico, gerarDoHistorico,
  fonteDaConta, fonteInventada, RESUMO_REAL_LIGADO, CASOS_REAIS_LIGADOS, PROCEDENCIA, resumirHistorico,
} from '../tools/core-licoes/historico.mjs';
import { criarGuarda, impressao } from '../tools/core-licoes/guarda.mjs';
import { exigirHistoricoReal, lerResumoHistorico, registroDaDecisao } from '../tools/core-licoes/servidor.mjs';
import { criarGeradorLocal } from '../tools/core-licoes/modelo.mjs';
import { gerarConversasFalsas, fetchContaFalsa } from './helpers/core-licoes-historico.mjs';

import { montarBlocos, conferirBloco, falaSegura, falaLeiga, VERSAO_ROTEIRO } from '../tools/core-licoes/conferencia.mjs';
import { identificar } from '../tools/core-licoes/casos.mjs';
import { motivoTexto, palavrasFrequentes } from '../tools/core-licoes/filtro-historico.mjs';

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
    assert.deepEqual(prepararHistorico(registros), { candidatos: [], recusados: 2, motivos: { nome_proprio: 1, preparacao: 1 } });
  }
});

test('recusa sem combinação de consultas distintas e compatíveis', async () => {
  const registros = await fonteInventada();
  assert.deepEqual(prepararHistorico(registros.slice(0, 1)), { candidatos: [], recusados: 1, motivos: { preparacao: 1 } });
  const duplicada = structuredClone(registros);
  duplicada[1].id = duplicada[0].id;
  assert.deepEqual(prepararHistorico(duplicada), { candidatos: [], recusados: 2, motivos: { preparacao: 2 } });
  registros[1].processing_meta.originalNexaFields.hda = registros[1].fields.hda.replace('5 dias', '2 dias');
  assert.deepEqual(prepararHistorico(registros), { candidatos: [], recusados: 2, motivos: { preparacao: 2 } });
  const resultado = await gerarDoHistorico({ fonte: async () => registros, gerar: () => assert.fail('Não deve chamar o modelo'), quantidade: 2, signal: sinal() });
  assert.deepEqual(resultado, { prontos: [], recusados: 2, motivos: { preparacao: 2 } });
});

test('roteiro divide HDA em caixa alta, listas, medicamentos, alergias e metadados na ordem', () => {
  const prontuario = {
    queixa_principal: 'Dor em punho esquerdo',
    hda: 'PACIENTE REFERE DOR EM PUNHO ESQUERDO HÁ 3 DIAS, ASSOCIADA A EDEMA LOCAL, NEGA FEBRE, VÔMITOS E TRAUMA. SEM DEMAIS QUEIXAS.',
    antecedentes: 'NÃO RELATADO NA CONSULTA', comorbidades: '',
    medicacoes: 'Losartana 50 mg e hidroclorotiazida 25 mg', alergias: 'Dipirona (coceira e manchas), penicilina (urticária)',
    meta_idade_anos: '45', meta_sexo: 'FEMININO',
  };
  assert.deepEqual(identificar(prontuario.hda), []);
  assert.ok(identificar('PACIENTE MARIA REFERE DOR').length);
  const blocos = montarBlocos(prontuario);
  assert.deepEqual(blocos.map(b => [b.tipo, b.texto]), [
    ['queixa_principal', prontuario.queixa_principal],
    ['hda', 'PACIENTE REFERE DOR EM PUNHO ESQUERDO HÁ 3 DIAS, ASSOCIADA A EDEMA LOCAL'],
    ['hda', 'NEGA FEBRE'], ['hda', 'NEGA VÔMITOS'], ['hda', 'NEGA TRAUMA'],
    ['fechamento', 'Sem demais queixas'],
    ['medicacoes', 'Losartana 50 mg'], ['medicacoes', 'hidroclorotiazida 25 mg'],
    ['alergias', 'Dipirona (coceira e manchas)'], ['alergias', 'penicilina (urticária)'],
    ['meta_idade_anos', '45 anos'], ['meta_sexo', 'FEMININO'],
  ]);
  assert.deepEqual(blocos.map(b => b.n), blocos.map((_, i) => i + 1));
  assert.deepEqual(blocos[1].elementos.numeros, [{ n: '3', u: 'dia' }]);
  assert.deepEqual(blocos[1].elementos.lados, ['esquerda']);
  assert.equal(blocos[2].elementos.polaridade, 'negativa');
  assert.deepEqual(blocos[2].elementos.sujeito, ['paciente']);
  for (const b of blocos) assert.equal(conferirBloco(b, falaSegura(b)), null, b.texto);
  assert.equal(conferirBloco(blocos[1], falaSegura(blocos[0])), 'formato_ou_identificacao');
  assert.equal(conferirBloco(blocos[0], { ...falaSegura(blocos[0]), extra: 'x' }), 'formato_ou_identificacao');
  assert.equal(conferirBloco(blocos[5], { n: 6, medico: 'Mais alguma coisa?', paciente: 'Não uso remédio.' }), 'fato_a_mais');
  const longa = montarBlocos({ hda: 'Nega febre, vômitos, tosse, náusea e trauma. Refere dor e edema e prurido e dispneia.' });
  assert.equal(longa.length, 7);
  assert.equal(longa[5].texto, 'Refere dor e edema e prurido');
  assert.deepEqual(montarBlocos({ hda: 'PACIENTE NEGA FEBRE, TOSSE E VÔMITOS E REFERE DOR.' }).map(b => b.elementos.polaridade),
    ['negativa', 'negativa', 'negativa', 'positiva']);
});

test('substitui apenas o bloco ruim; metade aceita, maioria recusa, formato e identificação protegidos', async () => {
  const gerar = async pedido => {
    const { casos } = await gerarConversasFalsas(pedido);
    const med = pedido.roteiros[0].findIndex(b => b.tipo === 'medicacoes');
    casos[0].blocos[med].paciente = 'Uso enalapril.';
    casos[1].blocos = [];
    return { casos };
  };
  const resultado = await gerarDoHistorico({ fonte: fonteInventada, gerar, quantidade: 2, signal: sinal() });
  assert.equal(resultado.recusados, 1);
  assert.deepEqual(resultado.motivos, { formato_ou_identificacao: 1 });
  const [caso] = resultado.prontos;
  assert.equal(caso.roteiro.versao, VERSAO_ROTEIRO);
  assert.equal(caso.roteiro.trocados, 1);
  assert.deepEqual(caso.roteiro.substituicoes.map(t => t.motivo), ['dose_ausente']);
  assert.deepEqual(caso.roteiro.motivos, { dose_ausente: 1 });
  assert.match(caso.original.conversa, /Uso Enalapril 2,5 mg/);
  assert.doesNotMatch(caso.original.conversa, /Maria/);
  for (const extra of [0, 1]) {
    const gerar = async p => {
      const { casos } = await gerarConversasFalsas(p);
      casos[0].blocos = casos[0].blocos.slice(0, Math.ceil(casos[0].blocos.length / 2) - extra);
      return { casos };
    };
    const r = await gerarDoHistorico({ fonte: fonteInventada, gerar, quantidade: 1, signal: sinal() });
    assert.equal(r.prontos.length, 1 - extra);
  }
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
    assert.deepEqual(Object.keys(pedido).sort(), ['quantidade', 'roteiros', 'signal']);
    verificar(JSON.stringify(pedido.roteiros));
    return gerarConversasFalsas(pedido);
  } });
  assert.equal(resultado.recusados, 1);
  assert.equal(resultado.prontos.length, 2);
  assert.ok(resultado.prontos.every(c => c.roteiro.trocados === 0));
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
  assert.deepEqual(salvo.origem, { tipo: PROCEDENCIA, contagem_por_tipo: atual.contagem_por_tipo, roteiro: atual.roteiro });
  assert.equal(salvo.versoes.length, 1);
  assert.equal(salvo.versoes[0].origem, 'medico');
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

const conferir = (tipo, texto, medico, paciente) => {
  const [bloco] = montarBlocos({ [tipo]: texto });
  return conferirBloco(bloco, { n: bloco.n, medico, paciente });
};

test('mutações por bloco: dose, tempo, lado, negativa, remédio, alergia, sujeito e evolução', () => {
  for (const [tipo, fato, medico, paciente, motivo] of [
    ['medicacoes', 'Enalapril 2,5 mg', 'Usa algum medicamento?', 'Uso enalapril.', 'dose_ausente'],
    ['medicacoes', 'Enalapril 2,5 mg', 'Usa algum medicamento?', 'Uso enalapril 25 mg.', 'dose_trocada'],
    ['medicacoes', 'Enalapril 2,5 mg', 'Usa algum medicamento?', 'Uso losartana 2,5 mg.', 'fato_ausente'],
    ['medicacoes', 'Enalapril 2,5 mg', 'Usa algum medicamento?', 'Uso enalapril 2,5 mg e losartana.', 'medicamento_a_mais'],
    ['medicacoes', 'Enalapril 2,5 mg', 'Usa algum medicamento?', 'Minha mãe usa enalapril 2,5 mg.', 'sujeito_trocado'],
    ['medicacoes', 'Enalapril 2,5 mg', 'Usa enalapril 2,5 mg?', 'Não.', 'polaridade_trocada'],
    ['hda', 'Dor no punho esquerdo há 6 dias', 'O que sente?', 'Dor no punho direito há 6 dias.', 'lado_trocado'],
    ['hda', 'Dor no punho esquerdo há 6 dias', 'O que sente?', 'Dor no punho há 6 dias.', 'lado_ausente'],
    ['hda', 'Dor no punho esquerdo há 6 dias', 'O que sente?', 'Dor no punho esquerdo há 9 dias.', 'numero_trocado'],
    ['hda', 'Dor no punho esquerdo há 6 dias', 'O que sente?', 'Dor no punho esquerdo.', 'numero_ausente'],
    ['hda', 'Dor no punho esquerdo', 'O que sente?', 'Dor no punho esquerdo há 6 dias.', 'numero_a_mais'],
    ['hda', 'Nega febre', 'Nega febre?', 'Sim, tenho febre.', 'polaridade_trocada'],
    ['hda', 'Nega febre', 'Tem febre?', 'Tenho febre.', 'polaridade_trocada'],
    ['hda', 'Nega febre', 'Tem febre?', 'Não, tenho febre.', 'polaridade_trocada'],
    ['hda', 'Nega febre', 'O que sente?', 'Não.', 'fato_ausente'],
    ['hda', 'Piora ao dobrar', 'Piora ao dobrar?', 'Não, melhora.', 'polaridade_trocada'],
    ['hda', 'Piora ao dobrar', 'Como está?', 'Melhora ao dobrar.', 'fato_a_mais'],
    ['hda', 'Piora ao dobrar', 'Como está?', 'Piora ao dobrar, tenho tosse.', 'fato_a_mais'],
    ['alergias', 'Dipirona (coceira)', 'Tem alergia?', 'Tenho alergia a dipirona.', 'fato_ausente'],
    ['alergias', 'Dipirona (coceira)', 'Tem alergia?', 'Tenho alergia a dipirona com coceira e iodo.', 'alergia_a_mais'],
    ['alergias', 'Dipirona (coceira)', 'Tem alergia à dipirona com coceira?', 'Não.', 'polaridade_trocada'],
    ['alergias', 'Dipirona', 'Tem alergia?', 'Tomo dipirona.', 'medicamento_a_mais'],
    ['antecedentes', 'Fratura no antebraço esquerdo há 8 anos', 'Algum antecedente?', 'Não lembro.', 'polaridade_trocada'],
    ['comorbidades', 'Hipertensão', 'Tem hipertensão?', 'Não.', 'polaridade_trocada'],
    ['meta_idade_anos', '43', 'Qual a sua idade?', 'Tenho 6 anos.', 'numero_trocado'],
  ]) assert.equal(conferir(tipo, fato, medico, paciente), motivo, paciente);
  assert.equal(conferir('medicacoes', 'Enalapril 2,5 mg', 'Usa enalapril?', 'Sim, 2,5 miligramas.'), null);
  assert.equal(conferir('medicacoes', 'Enalapril 2,5 mg', 'Usa enalapril 2,5 mg?', 'Sim.'), null);
  assert.equal(conferir('antecedentes', 'Fratura no antebraço esquerdo há 8 anos', 'Algum antecedente?', 'Há 8 anos, fraturei o antebraço esquerdo.'), null);
  assert.equal(conferir('hda', 'Piora ao estender', 'Piora ao estender?', 'Sim, piora quando estendo.'), null);
  assert.equal(conferir('comorbidades', 'Hipertensão', 'Tem hipertensão?', 'Sim.'), null);
});

test('trechos do Qwen inventado: negativas e extenso aceitos, acréscimos reais recusados', async () => {
  const exemplos = JSON.parse(await readFile(new URL('./fixtures/core-licoes-conversas-inventadas.json', import.meta.url), 'utf8'));
  const trecho = (i, texto, medico, paciente, motivo, tipo = 'hda') => {
    assert.ok(exemplos[i].c.includes('MÉDICO: ' + medico + '\nPACIENTE: ' + paciente));
    const b = montarBlocos(exemplos[i].f).find(b => b.tipo === tipo && b.texto === texto);
    assert.ok(b, texto);
    assert.equal(conferirBloco(b, { n: b.n, medico, paciente }), motivo, paciente);
  };
  trecho(0, 'Nega uso de medicação contínua', 'Usa algum medicamento continuamente?', 'Não, não uso.', null, 'medicacoes');
  trecho(1, 'Nega falta de ar', 'Compreendo. Você nega falta de ar?', 'Sim, não tenho falta de ar.', null);
  trecho(2, 'Nega trauma na cabeça', 'Nega trauma na cabeça?', 'Sim, nego.', null);
  trecho(2, 'Penicilina', 'Tem alergia a algum medicamento?', 'Tenho alergia à Penicilina, com reação de urticária.', 'fato_a_mais', 'alergias');
  trecho(3, 'Nega rigidez na nuca', 'Nega rigidez na nuca?', 'Sim, não tenho rigidez na nuca.', null);
  trecho(4, 'Amigdalectomia há 10 anos', 'Alguém da família tem histórico de amigdalectomia?', 'Meu pai teve amigdalectomia há 10 anos.', 'sujeito_trocado', 'antecedentes');
  trecho(5, 'Nega febre', 'Nega febre?', 'Sim, não tenho febre.', null);
  const febre = exemplos[1].c.match(/tenho febre de 38,5 graus há dois dias\./)[0];
  assert.equal(conferir('hda', 'Febre de 38,5 graus há 2 dias', 'Teve febre?', febre), null);
  trecho(3, 'Cefaleia', 'Boa tarde, como está se sentindo?', 'Boa tarde, estou com uma cefaleia forte, principalmente na região frontal.', 'fato_a_mais', 'queixa_principal');
  trecho(3, 'Cefaleia', 'Está com algum tipo de melhora ou piora dos sintomas?', 'A cefaleia piorou ao longo do dia.', 'fato_a_mais', 'queixa_principal');
  assert.ok(conferir('queixa_principal', 'Diarreia', 'Pode tomar um anti-diarréico?', 'Sim, posso tomar.'));
});

test('vocabulário leigo versionado e números por extenso de um a cem', () => {
  for (const [clinico, leigo] of [
    ['Cefaleia', 'dor de cabeça'], ['Êmese', 'vômitos'], ['Dispneia', 'falta de ar'],
    ['Diarreia', 'intestino solto'], ['Náusea', 'enjoo'], ['Edema', 'inchaço'],
    ['Disúria', 'ardência para urinar'], ['Odinofagia', 'dor para engolir'],
    ['Odinofagia', 'dor de garganta'], ['Prurido', 'coceira'], ['Pirexia', 'febre'],
  ]) assert.equal(conferir('hda', clinico, 'O que sente?', 'Tenho ' + leigo + '.'), null, clinico);
  for (const [n, escrito] of [[1, 'um'], [2, 'dois'], [17, 'dezessete'], [23, 'vinte e três'], [99, 'noventa e nove'], [100, 'cem']]) {
    assert.equal(conferir('hda', 'Tosse há ' + n + ' dias', 'Tem tosse?', 'Tenho tosse há ' + escrito + ' dias.'), null, escrito);
  }
  assert.equal(conferir('meta_idade_anos', '43', 'Quantos anos você tem?', 'Quarenta e três.'), null);
  assert.equal(conferir('hda', 'Tosse há 2 dias', 'Tem tosse há quantos dias?', 'Dois.'), null);
  assert.equal(conferir('medicacoes', 'Enalapril 2,5 mg', 'Toma enalapril em mg?', '2,5.'), null);
  assert.equal(conferir('hda', 'Nega febre', 'Tem febre?', 'Não.'), null);
  assert.equal(conferir('hda', 'Nega febre', 'Nega febre?', 'Sim, não tenho.'), null);
  assert.equal(conferir('hda', 'Nega febre', 'Nega febre?', 'Sim, nego.'), null);
  assert.equal(conferir('alergias', 'Dipirona (prurido)', 'Tem alergia?', 'Tenho alergia à dipirona, com coceira.'), null);
  assert.equal(conferir('alergias', 'Dipirona - prurido', 'Tem alergia?', 'Tenho alergia à dipirona, com coceira.'), null);
  assert.ok(conferir('alergias', 'Prurido', 'Tem alergia?', 'Tenho alergia a coceira.'));
  assert.ok(conferir('alergias', 'Penicilina', 'Tem alergia?', 'Tenho alergia a penicilina e penicilinas.'));
  assert.ok(conferir('medicacoes', 'Cefaleia 5 mg', 'Usa algum remédio?', 'Uso dor de cabeça 5 mg.'));
});

test('conta: login e três GET limitados ao dono, nenhuma escrita ou segredo em erros', async () => {
  assert.equal(RESUMO_REAL_LIGADO, true);
  assert.equal(CASOS_REAIS_LIGADOS, false);
  const registros = Array.from({ length: 650 }, (_, i) => ({ ...registro('Tosse', 'Tosse com catarro'), id: 'inventado-' + i }));
  const chamadas = [];
  const conta = fonteDaConta({ fetch: fetchContaFalsa(registros, chamadas) });
  await assert.rejects(conta.ler(), /Entre novamente/);
  await conta.entrar({ email: 'medico@example.invalid', senha: 'senha-ficticia' });
  assert.equal(conta.conectada(), true);
  assert.equal((await conta.ler()).length, 600);
  assert.deepEqual(chamadas.map(c => c.opcoes.method), ['POST', 'GET', 'GET', 'GET']);
  const [login, ...gets] = chamadas;
  assert.equal(login.url.pathname, '/auth/v1/token');
  assert.equal(login.url.searchParams.get('grant_type'), 'password');
  assert.deepEqual(JSON.parse(login.opcoes.body), { email: 'medico@example.invalid', password: 'senha-ficticia' });
  assert.match(login.url.hostname, /^[a-z0-9]+\.supabase\.co$/);
  assert.ok(login.opcoes.headers.apikey);
  for (const [i, { url, opcoes }] of gets.entries()) {
    assert.equal(url.origin, login.url.origin);
    assert.equal(url.pathname, '/rest/v1/consultation_history');
    assert.equal(url.searchParams.get('select'), 'id,fields,originalNexaFields:processing_meta->originalNexaFields,sem_ia:processing_meta->sem_ia');
    assert.equal(url.searchParams.get('user_id'), 'eq.00000000-0000-4000-8000-000000000001');
    assert.equal(url.searchParams.get('order'), 'created_at.desc,id.desc');
    assert.equal(url.searchParams.get('limit'), '200');
    assert.equal(url.searchParams.get('offset'), String(i * 200));
    assert.equal(opcoes.headers.Authorization, 'Bearer token-ficticio');
    assert.equal(opcoes.body, undefined);
    assert.equal(opcoes.redirect, 'error');
  }
  conta.sair();
  assert.equal(conta.conectada(), false);
  await assert.rejects(conta.ler(), /Entre novamente/);
  assert.equal(chamadas.length, 4);
  const falha = fonteDaConta({ fetch: async () => { throw new Error('senha-ficticia token-ficticio'); } });
  await assert.rejects(falha.entrar({ email: 'x', senha: 'senha-ficticia' }), e => !/ficticio/.test(e.message));
});

test('sair durante login impede que resposta tardia recrie a sessão', async () => {
  let responder, chegou;
  const iniciou = new Promise(resolve => { chegou = resolve; });
  const conta = fonteDaConta({ fetch: async () => {
    chegou();
    return new Promise(resolve => { responder = resolve; });
  } });
  const entrando = conta.entrar({ email: 'x@example.invalid', senha: 'senha-ficticia' });
  await iniciou;
  conta.sair();
  responder({ ok: true, json: async () => ({ access_token: 'token-ficticio', user: { id: '00000000-0000-4000-8000-000000000001' } }) });
  await assert.rejects(entrando, /Não foi possível entrar/);
  assert.equal(conta.conectada(), false);
});

test('resumo só tem dia, total e tipos por campo, com supressão de 1 e 2; guarda local', async t => {
  const registros = [registro('Tosse', 'Tosse com catarro'), registro('Tosse', 'Tosse com catarro'), registro('Tosse', 'Tosse com catarro'),
    registro('Febre', ''), registro('Dor à direita', 'Dor à esquerda'), registro('Dor à direita', 'Dor à esquerda'),
    { ...registro('Febre', ''), sem_ia: true },
    { fields: { 'nome-ficticio': 'texto novo' }, processing_meta: { originalNexaFields: { 'nome-ficticio': 'texto anterior' } } }];
  const resumo = resumirHistorico(registros, '2026-12-28');
  assert.deepEqual(resumo, { gerado_em: '2026-12-28', consultas_lidas: 8, consultas_corrigidas: 6,
    por_campo: { hda: { faltou: 3, sobrou: 'menos de 3', 'trocou lado': 'menos de 3' } }, aproveitamento: { virariam_caso: 0, preparacao: 7 } });
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-resumo-teste-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const guarda = criarGuarda(pasta);
  guarda.guardarResumo(resumo);
  const caminho = join(pasta, 'resumo-erros.json');
  assert.deepEqual(JSON.parse(await readFile(caminho, 'utf8')), resumo);
  assert.equal((await stat(caminho)).mode & 0o777, 0o600);
  guarda.guardarResumo(resumirHistorico([], '2026-12-28'));
  assert.equal(JSON.parse(await readFile(caminho, 'utf8')).consultas_lidas, 0);
});

test('consulta sem correção não conta como acerto nem vira caso', () => {
  const iguais = Array.from({ length: 5 }, () => registro('Tosse há 3 dias', 'Tosse há 3 dias'));
  const resumo = resumirHistorico(iguais);
  assert.equal(resumo.consultas_lidas, 5);
  assert.equal(resumo.consultas_corrigidas, 0);
  assert.deepEqual(resumo.por_campo, {});
  assert.equal(prepararHistorico(iguais).candidatos.length, 0);
  assert.equal(resumirHistorico([...iguais, registro('Tosse', 'Tosse seca')]).consultas_corrigidas, 'menos de 3');
});

test('prepara 600 consultas inventadas em menos de cinco segundos', async () => {
  const exemplos = await fonteInventada();
  const registros = Array.from({ length: 600 }, (_, i) => ({ ...structuredClone(exemplos[i % 2]), id: 'inventado-' + i }));
  const inicio = performance.now();
  const resumo = resumirHistorico(registros);
  const resultado = prepararHistorico(registros, 10);
  const tempo = performance.now() - inicio;
  console.log('Preparação de 600 consultas inventadas: ' + tempo.toFixed(1) + ' ms');
  assert.equal(resumo.consultas_lidas, 600);
  assert.equal(resultado.candidatos.length, 2);
  assert.ok(tempo < 5000, tempo + ' ms');

  // 600 textos diferentes, todos na mesma dificuldade e sem complemento compatível.
  const distintos = Array.from({ length: 600 }, (_, i) => {
    const r = structuredClone(exemplos[0]);
    r.id = 'distinto-' + i;
    r.fields.hda = r.fields.hda.replace('3 dias', (i + 1) + ' dias');
    r.processing_meta.originalNexaFields.hda = r.fields.hda.replace('Piora', 'Melhora');
    return r;
  });
  const inicioDistintos = performance.now();
  const semCandidatos = prepararHistorico(distintos, 10);
  const tempoDistintos = performance.now() - inicioDistintos;
  console.log('Preparação de 600 consultas distintas: ' + tempoDistintos.toFixed(1) + ' ms');
  assert.equal(semCandidatos.candidatos.length, 0);
  assert.equal(semCandidatos.recusados, 600);
  assert.ok(tempoDistintos < 5000, tempoDistintos + ' ms');
});

test('adaptador do modelo local envia apenas blocos transformados e pede pares numerados', async t => {
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-historico-modelo-falso-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const executavel = join(pasta, 'python-falso');
  await writeFile(join(pasta, 'config.json'), '{}');
  await writeFile(join(pasta, 'modelo-falso.cjs'), `
    const assert = require('node:assert/strict');
    const p = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    assert.deepEqual(Object.keys(p).sort(), ['instrucao', 'quantidade', 'roteiros']);
    assert.equal(p.quantidade, 1);
    assert.equal(p.roteiros[0].find(b => b.tipo === 'meta_idade_anos').texto, '43 anos');
    assert.equal(p.roteiros[0].find(b => b.tipo === 'medicacoes').texto, 'Enalapril 2,5 mg');
    assert.match(p.instrucao, /um item por bloco/);
    assert.doesNotMatch(JSON.stringify(p.roteiros), /consulta-inventada-|Melhora ao|punho direito/);
    assert.equal(process.env.HF_HUB_OFFLINE, '1');
    console.log(JSON.stringify({ casos: [{ blocos: [{ n: 1, medico: 'Tudo bem?', paciente: 'Sim.' }] }], versao: 'falso', mlx_lm: 'falso', config_sha256: '0'.repeat(64) }));
  `);
  await writeFile(executavel, '#!/bin/sh\nexec "' + process.execPath + '" "$(dirname "$0")/modelo-falso.cjs"\n', { mode: 0o700 });
  const { candidatos: [{ prontuario }] } = prepararHistorico(await fonteInventada(), 1);
  const gerar = criarGeradorLocal({ python: executavel, modelo: pasta });
  const resposta = await gerar({ roteiros: [montarBlocos(prontuario)], quantidade: 1, signal: sinal() });
  assert.deepEqual(resposta.casos, [{ blocos: [{ n: 1, medico: 'Tudo bem?', paciente: 'Sim.' }] }]);
});

test('proteção: resumo real liberado, geração real bloqueada e leitura retorna apenas contagens', async () => {
  assert.doesNotThrow(() => exigirHistoricoReal(true));
  assert.throws(() => exigirHistoricoReal(false), /desligada/);
  const registros = await fonteInventada();
  registros[0].fields.hda += ' Nome fictício secreto.';
  const resumo = await lerResumoHistorico(async () => registros, sinal());
  assert.equal(resumo.consultas_lidas, 2);
  assert.deepEqual(Object.keys(resumo).sort(), ['aproveitamento', 'consultas_corrigidas', 'consultas_lidas', 'gerado_em', 'por_campo']);
  assert.doesNotMatch(JSON.stringify(resumo), /secreto|consulta-inventada|punho/);
});

test('proteção: vocabulário e identificação independem de caixa, acento e frequência', async () => {
  const frequentes = new Set(['inventadopolis', 'inventadinho', 'maria', 'joao', 'xilofantico']);
  for (const [texto, motivo] of [
    ['Refere dor e MARIA acompanhou', 'nome_proprio'], ['Refere dor e maria acompanhou', 'nome_proprio'],
    ['Refere dor e JOÃO acompanhou', 'nome_proprio'], ['Refere dor e joao acompanhou', 'nome_proprio'],
    ['A mãe inventadinho relata dor', 'titulo_parentesco'], ['O filho inventadinho relata dor', 'titulo_parentesco'],
    ['O dr. inventadinho refere dor', 'titulo_parentesco'], ['A SRA. INVENTADINHO refere dor', 'titulo_parentesco'],
    ['Mora em inventadopolis', 'local'], ['Trabalha em inventadopolis', 'local'],
    ['Na empresa inventadopolis', 'local'], ['No bairro inventadopolis', 'local'],
    ['Refere dor em 12/03/2001', 'data_completa'], ['Telefone (00) 99999-0000', 'telefone'],
    ['RG 12.345.678-9', 'documento'], ['Paciente de 90 anos', 'idade'], ['Noventa e dois anos', 'idade'],
  ]) assert.equal(motivoTexto(texto, frequentes), motivo, texto);
  assert.equal(motivoTexto('Refere dor xilofântico', new Set()), 'palavra_incomum');
  assert.equal(motivoTexto('Refere dor XILOFANTICO', frequentes), null);
  assert.equal(motivoTexto('Reflexo cremastérico', new Set()), null);
  assert.equal(motivoTexto('Mãe usa enalapril', new Set()), null);
  assert.equal(motivoTexto('Dor há cinco dias', new Set()), null);
  assert.equal(motivoTexto('90', new Set(), 'meta_idade_anos'), 'idade');
  assert.equal(motivoTexto('89', new Set(), 'meta_idade_anos'), null);

  for (const campo of ['fields', 'original']) {
    const registros = await fonteInventada();
    const alvo = campo === 'fields' ? registros[0].fields : registros[0].processing_meta.originalNexaFields;
    alvo.hda += ' Xilofântico.';
    const preparado = prepararHistorico(registros);
    assert.equal(preparado.candidatos.length, 0);
    assert.equal(preparado.motivos.palavra_incomum, 1);
    assert.doesNotMatch(JSON.stringify(preparado), /xilofântico/i);
  }
});

test('proteção: cinco consultas distintas, não cinco ocorrências ou cópias', async () => {
  const exemplo = { id: 'inventado-0', fields: { hda: 'xilofântico '.repeat(8) }, processing_meta: { originalNexaFields: { hda: 'XILOFÂNTICO' } } };
  const registros = Array.from({ length: 4 }, (_, i) => ({ ...exemplo, id: 'inventado-' + i }));
  assert.equal(palavrasFrequentes([...registros, exemplo]).has('xilofantico'), false);
  assert.equal(palavrasFrequentes([...registros, { ...exemplo, id: 'inventado-4' }]).has('xilofantico'), true);
  const consultas = await fonteInventada();
  consultas[0].fields.hda += ' Xilofântico.';
  // As consultas que não têm correção também contam na frequência da leitura.
  const apoio = Array.from({ length: 4 }, (_, i) => ({ id: 'apoio-' + i, fields: { hda: 'Xilofântico' } }));
  assert.equal(prepararHistorico([...consultas, ...apoio]).candidatos.length, 2);
});

test('proteção: conversa gerada com nome, local ou palavra rara é trocada pela fala do programa', async () => {
  for (const [texto, motivo] of [['Refere dor e maria chegou.', 'nome_proprio'], ['Mora em inventadopolis.', 'local'], ['Xilofântico.', 'palavra_incomum'], ['Tenho 92 anos.', 'idade']]) {
    const resultado = await gerarDoHistorico({ fonte: fonteInventada, quantidade: 2, signal: sinal(), gerar: async pedido => {
      const { casos } = await gerarConversasFalsas(pedido);
      casos[0].blocos[0].paciente = texto;
      return { casos };
    } });
    assert.equal(resultado.prontos.length, 2);
    assert.equal(resultado.prontos[0].roteiro.trocados, 1);
    assert.equal(motivoTexto(texto, new Set()), motivo);
    assert.doesNotMatch(JSON.stringify(resultado), new RegExp(texto.replace('.', ''), 'i'));
  }
});

test('nome com acento e "de nome" são percebidos; frase clínica comum passa', () => {
  for (const t of ['PACIENTE TEMÍSTOCLES REFERE DOR', 'PACIENTE SEMÍRAMIS', 'PACIENTE DE NOME CLÁUDIA', 'nome: beltrano', 'nome:beltrano', 'se chama fulano', 'chamado fulano', 'Meu nome é Cicrana']) assert.ok(identificar(t).length, t);
  for (const t of ['PACIENTE DE 43 ANOS', 'PACIENTE TEM FEBRE', 'PACIENTE COM TOSSE', 'Paciente nega febre']) assert.equal(identificar(t).length, 0, t);
});

test('nome declarado é recusado no histórico mesmo quando a palavra é frequente', () => {
  assert.equal(motivoTexto('paciente de nome xilofante', new Set(['xilofante', 'nome'])), 'formato_ou_identificacao');
});

test('remédio citado na queixa não passa como remédio em uso nem como alergia', () => {
  const blocos = montarBlocos({ queixa_principal: 'Coceira após dipirona', hda: '', comorbidades: '', antecedentes: '', medicacoes: 'Enalapril 5 mg', alergias: 'Penicilina', meta_sexo: '', meta_idade_anos: '' });
  const conferirTipo = (tipo, medico, paciente) => { const b = blocos.find(b => b.tipo === tipo); return conferirBloco(b, { n: b.n, medico, paciente }); };
  assert.ok(conferirTipo('medicacoes', 'Usa algum medicamento?', 'Uso enalapril 5 mg e dipirona.'));
  assert.ok(conferirTipo('alergias', 'Tem alergia?', 'Tenho alergia a penicilina e dipirona.'));
  assert.equal(conferirTipo('medicacoes', 'Usa algum medicamento?', 'Uso enalapril 5 mg.'), null);
});

test('fala leiga troca a linguagem de prontuário sem mudar o sentido', () => {
  for (const [de, para] of [['nega febre', 'Não tenho febre'], ['Sim, refiro náusea', 'Sim, tenho náusea'], ['Não, nego alergias', 'Não, não tenho alergias'], ['nega uso de medicação contínua', 'Não faço uso de medicação contínua'], ['Sem demais queixas', 'Não, só isso'], ['Sim, nego.', 'Sim, nego.']]) assert.equal(falaLeiga(de), para);
});

test('proteção: descarte histórico sem conteúdo, correção e aprovação só com versão final; ditada mantém histórico', async t => {
  const { prontos } = await gerarDoHistorico({ fonte: fonteInventada, gerar: gerarConversasFalsas, quantidade: 1, signal: sinal() });
  const atual = { id: randomUUID(), ...prontos[0] };
  const procedencia = { tipo: PROCEDENCIA };
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-licoes-protecao-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const guarda = criarGuarda(pasta);
  guarda.acrescentar(registroDaDecisao(atual, procedencia, { acao: 'descartar', caso: atual.sugerido }));
  const descarte = JSON.parse(await readFile(guarda.arquivo, 'utf8'));
  assert.deepEqual(descarte, { id: atual.id, situacao: 'descartado', dia: new Date().toLocaleDateString('sv-SE'), blocos: atual.roteiro.total });
  const editado = structuredClone(atual.sugerido);
  editado.prontuario.hda = 'Dor no punho esquerdo.';
  editado.conversa = 'MÉDICO: Qual a queixa?\nPACIENTE: Dor no punho esquerdo.';
  guarda.acrescentar(registroDaDecisao(atual, procedencia, { acao: 'corrigir', caso: editado }));
  const linhas = (await readFile(guarda.arquivo, 'utf8')).trim().split('\n');
  const corrigido = JSON.parse(linhas[1]);
  assert.deepEqual(corrigido.versoes, [{ versao: 3, origem: 'medico', caso: editado, campos_alterados: ['conversa', 'hda'] }]);
  assert.doesNotMatch(linhas[1], /Piora ao dobrar/);
  assert.throws(() => registroDaDecisao(atual, procedencia, { acao: 'corrigir', caso: { ...editado, conversa: editado.conversa + ' Maria.' } }), /proteção/);
  const aprovado = registroDaDecisao(atual, procedencia, { acao: 'aprovar', caso: atual.sugerido });
  assert.deepEqual(aprovado.versoes, [{ versao: 3, origem: 'medico', caso: atual.sugerido }]);
  const ditada = registroDaDecisao(atual, { licao: 'Lição inventada' }, { acao: 'corrigir', caso: editado });
  assert.deepEqual(ditada.versoes.map(v => v.caso), [atual.original, atual.sugerido, editado]);
});
