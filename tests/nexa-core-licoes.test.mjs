// Fixtures exclusivamente de desenvolvimento. Nunca enviar ao modelo nem guardar na pasta real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { identificar, validarCaso, validarPedido, prepararCasos } from '../tools/core-licoes/casos.mjs';
import { criarGuarda, impressao } from '../tools/core-licoes/guarda.mjs';
import { criarGeradorLocal, INSTRUCAO } from '../tools/core-licoes/modelo.mjs';
import { iniciarServidor } from '../tools/core-licoes/servidor.mjs';

const LICAO = 'Evitar registrar como negado um sintoma que não foi perguntado.';
function fixture(i = 1) {
  return {
    conversa: 'MÉDICO: Qual a queixa?\nPACIENTE: Coceira há ' + i + ' dias.',
    prontuario: {
      queixa_principal: 'Coceira',
      hda: 'Paciente refere coceira há ' + i + ' dias. Nega febre.',
      comorbidades: 'NÃO RELATADO NA CONSULTA',
      antecedentes: 'NÃO RELATADO NA CONSULTA',
      medicacoes: 'NÃO RELATADO NA CONSULTA',
      alergias: 'NÃO RELATADO NA CONSULTA',
      meta_sexo: 'INDETERMINADO',
      meta_idade_anos: '',
    },
  };
}

const geradorFalso = async ({ quantidade }) => ({
  casos: Array.from({ length: quantidade }, (_, i) => fixture(i + 1)),
  modelo_aberto: 'gerador falso para teste', versao: 'fixture/1',
});

async function ambiente(t, opcoes = {}) {
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-licoes-teste-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const app = await iniciarServidor({ pasta, gerar: geradorFalso, ...opcoes });
  t.after(() => app.fechar());
  const arquivo = join(pasta, 'casos.jsonl');
  async function api(rota, dados, headers = {}) {
    return http(app.url + 'api/' + rota, dados, { Origin: app.origem, ...headers });
  }
  async function esperar(estados) {
    for (let i = 0; i < 100; i++) {
      const { corpo } = await api('estado');
      if (estados.includes(corpo.estado)) return corpo;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('O servidor não chegou ao estado esperado');
  }
  return { app, pasta, arquivo, api, esperar };
}

function http(url, dados, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(url, {
      method: dados === undefined ? 'GET' : 'POST',
      headers: { ...(dados === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
    }, res => {
      const partes = [];
      res.on('data', parte => partes.push(parte));
      res.on('end', () => {
        const texto = Buffer.concat(partes).toString();
        const corpo = res.headers['content-type']?.includes('application/json') ? JSON.parse(texto) : texto;
        resolve({ status: res.statusCode, corpo, headers: res.headers });
      });
    });
    req.on('error', reject);
    req.end(dados === undefined ? undefined : JSON.stringify(dados));
  });
}

test('checagem local identifica os seis tipos e não bloqueia lição sem identificadores', () => {
  for (const [texto, esperado] of [
    ['paciente Maria', /nome próprio/], ['dona Joana', /nome próprio/], ['seu Carlos', /nome próprio/],
    ['paciente maria', /nome próprio/], ['CPF 000.111.222-33', /CPF/],
    ['(00) 99999-0000', /telefone/], ['+55 00 99999-0000', /telefone/],
    ['12/03/2001', /data completa/], ['2001-03-12', /data completa/], ['12 de março de 2001', /data completa/],
    ['Rua Inventada, 123', /endereço/], ['Hospital Exemplo', /hospital/],
  ]) {
    assert.match(identificar(texto).join(' '), esperado, texto);
    assert.throws(() => validarPedido({ licao: texto }), /Retire os dados/);
  }
  assert.deepEqual(validarPedido({ licao: 'a mãe toma losartana e o texto pôs na paciente' }), {
    licao: 'a mãe toma losartana e o texto pôs na paciente', quantidade: 5,
  });
  assert.deepEqual(identificar(LICAO), []);
});

test('validação estrita de pedido, casos, quantidade e conferências', () => {
  assert.throws(() => validarPedido({ licao: '' }));
  assert.throws(() => validarPedido({ licao: LICAO, quantidade: 11 }));
  assert.throws(() => validarPedido({ licao: LICAO, quantidade: 1.5 }));
  assert.deepEqual(validarCaso(fixture()), fixture());
  assert.throws(() => validarCaso({ ...fixture(), extra: true }));
  assert.throws(() => validarCaso({ ...fixture(), conversa: 'texto sem papéis' }));
  assert.throws(() => validarCaso({ ...fixture(), prontuario: { ...fixture().prontuario, hda: 1 } }));
  assert.throws(() => validarCaso({ ...fixture(), prontuario: { ...fixture().prontuario, meta_idade_anos: '900' } }));
  assert.throws(() => validarCaso({ ...fixture(), prontuario: { ...fixture().prontuario, meta_sexo: 'X' } }));
  const semCampo = fixture();
  delete semCampo.prontuario.alergias;
  assert.throws(() => validarCaso(semCampo));
  assert.throws(() => validarCaso({ ...fixture(), conversa: 'MÉDICO: Oi.\nPACIENTE: Moro na Rua Inventada.' }), /endereço/);
  // Um caso errado não derruba os válidos: ele é recusado e contado.
  const parcial = prepararCasos([fixture(1), null, fixture(1), { conversa: 'x' }, fixture(2)], 5);
  assert.equal(parcial.prontos.length, 2);
  assert.equal(parcial.recusados, 3);
  assert.equal(prepararCasos([fixture()], 2).recusados, 1);
  assert.throws(() => prepararCasos([null, { conversa: 'x' }], 2), /Tente gerar novamente/);
  assert.throws(() => prepararCasos([fixture(1), fixture(2)], 1), /formato/);
  const { prontos: [caso] } = prepararCasos([fixture()], 1);
  assert.ok(caso.campos_ajustados.includes('hda'));
  assert.match(caso.sugerido.prontuario.hda, /Sem demais queixas\.$/);
  assert.ok(caso.alertas_sugerido.includes('negativa inventada: febre'));
  assert.equal(caso.alertas_sugerido.filter(x => x.includes('negativa inventada: febre')).length, 1);
  assert.equal(INSTRUCAO.texto.includes(fixture().conversa), false);
});

test('nenhum caso é gravado ou aprovado sem uma decisão; versões, hash e elegibilidade', async t => {
  const { api, esperar, arquivo } = await ambiente(t);
  assert.equal((await api('gerar', { licao: 'paciente Maria' })).status, 400);
  assert.equal((await api('estado')).corpo.estado, 'ocioso');
  assert.equal((await api('gerar', { licao: LICAO, quantidade: 3 })).status, 200);
  const primeira = await esperar(['pronto']);
  assert.equal(primeira.total, 3);
  assert.equal(primeira.revisados, 0);
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
  assert.equal((await api('gerar', { licao: LICAO })).status, 400);
  const editado = structuredClone(primeira.atual.sugerido);
  editado.prontuario.hda = 'Paciente refere coceira há 1 dia.';
  assert.equal((await api('revisar', { id: primeira.atual.id, acao: 'aprovar', caso: editado })).status, 400);
  const identificavel = structuredClone(editado);
  identificavel.prontuario.hda = 'Paciente Maria relata coceira.';
  assert.equal((await api('conferir', { id: primeira.atual.id, caso: identificavel })).status, 400);
  assert.equal((await api('revisar', { id: primeira.atual.id, acao: 'corrigir', caso: identificavel })).status, 400);
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
  assert.deepEqual((await api('conferir', { id: primeira.atual.id, caso: editado })).corpo.alertas, []);
  const segunda = (await api('revisar', { id: primeira.atual.id, acao: 'corrigir', caso: editado, elegivel_treino: true })).corpo;
  assert.equal(segunda.revisados, 1);
  const bytesAntes = await readFile(arquivo);
  const um = JSON.parse(bytesAntes.toString());
  assert.equal(um.situacao, 'corrigido_e_aprovado');
  assert.deepEqual(um.versoes.map(v => v.caso), [primeira.atual.original, primeira.atual.sugerido, editado]);
  assert.equal(um.origem.licao, LICAO);
  assert.equal(um.origem.modelo_aberto, 'gerador falso para teste');
  assert.equal(um.origem.instrucao.texto, INSTRUCAO.texto);
  assert.equal((await api('revisar', { id: primeira.atual.id, acao: 'descartar' })).status, 400);
  const terceira = (await api('revisar', { id: segunda.atual.id, acao: 'aprovar', caso: segunda.atual.sugerido })).corpo;
  assert.equal(terceira.revisados, 2);
  assert.equal((await api('revisar', { id: terceira.atual.id, acao: 'descartar' })).corpo.estado, 'fim');
  const bytesDepois = await readFile(arquivo);
  assert.deepEqual(bytesDepois.subarray(0, bytesAntes.length), bytesAntes);
  const registros = bytesDepois.toString().trim().split('\n').map(JSON.parse);
  assert.deepEqual(registros.map(r => r.situacao), ['corrigido_e_aprovado', 'aprovado', 'descartado']);
  for (const { impressao_sha256, ...registro } of registros) {
    assert.equal(impressao_sha256, impressao(registro));
    assert.equal(registro.esquema, 'nexa-core-licoes/1');
    assert.equal(registro.revisado_por, 'medico');
    assert.equal(registro.classe, 'desenvolvimento');
    assert.equal(registro.elegivel_treino, false);
    assert.equal(registro.elegivel_prova, false);
    assert.equal(registro.elegivel_avaliacao, false);
    assert.ok(Number.isFinite(Date.parse(registro.data)));
  }
  assert.equal(registros[2].versoes.length, 2);
});

test('guarda recusa pasta do repositório, link para dentro e linha incompleta', async t => {
  assert.throws(() => criarGuarda(new URL('../tools/core-licoes', import.meta.url).pathname), /fora do repositório/);
  const pasta = await mkdtemp(join(tmpdir(), 'nexa-licoes-guarda-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const link = join(pasta, 'link');
  await symlink(new URL('../tools/core-licoes', import.meta.url).pathname, link);
  assert.throws(() => criarGuarda(link), /fora do repositório/);
  const guarda = criarGuarda(pasta);
  await writeFile(guarda.arquivo, '{"incompleto":');
  assert.throws(() => guarda.acrescentar({ teste: true }), /linha incompleta/);
  assert.equal(await readFile(guarda.arquivo, 'utf8'), '{"incompleto":');
});

test('servidor só escuta loopback e recusa Host, Origin e token errados', async t => {
  const { app, api } = await ambiente(t);
  assert.equal(app.servidor.address().address, '127.0.0.1');
  const pagina = await http(app.url);
  assert.equal(pagina.status, 200);
  assert.match(pagina.corpo, /Gerador de casos sintéticos/);
  assert.match(pagina.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal((await http(app.url + 'app.js')).status, 200);
  assert.equal((await http(app.url + 'estilo.css')).status, 200);
  assert.equal((await api('estado', undefined, { Host: 'localhost:1234' })).status, 403);
  assert.equal((await api('estado', undefined, { Origin: 'https://externo.invalid' })).status, 403);
  assert.equal((await api('gerar', { licao: LICAO }, { Origin: 'null' })).status, 403);
  assert.equal((await http(app.url + 'api/gerar', { licao: LICAO })).status, 403);
  assert.equal((await http(app.origem + '/token-errado/api/estado')).status, 403);
  assert.equal((await http(app.origem + '/')).status, 403);
  assert.equal((await api('estado')).corpo.estado, 'ocioso');
});

test('cancelamento mantém pedido único até o processo falso terminar e não guarda casos', async t => {
  let sinal;
  let concluir;
  const gerar = ({ signal }) => {
    sinal = signal;
    return new Promise(resolve => { concluir = resolve; });
  };
  const { api, esperar, arquivo } = await ambiente(t, { gerar });
  await api('gerar', { licao: LICAO, quantidade: 1 });
  assert.equal((await api('gerar', { licao: LICAO })).status, 400);
  assert.equal((await api('cancelar', {})).corpo.estado, 'cancelando');
  assert.equal(sinal.aborted, true);
  assert.equal((await api('gerar', { licao: LICAO })).status, 400);
  concluir(await geradorFalso({ quantidade: 1 }));
  assert.equal((await esperar(['cancelado'])).revisados, 0);
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
});

test('tempo limite cancela a geração falsa', async t => {
  const gerar = ({ signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  const { api, esperar, arquivo } = await ambiente(t, { gerar, tempoLimiteMs: 20 });
  await api('gerar', { licao: LICAO, quantidade: 1 });
  assert.match((await esperar(['cancelado'])).mensagem, /Tempo limite/);
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
});

test('modelo ausente informa como localizar o ambiente sem executar Python', async t => {
  const pastaInexistente = join(tmpdir(), 'nexa-modelo-ausente-' + process.pid);
  // O executável existe, porém a pasta do modelo não. Ele não deve ser iniciado.
  const gerar = criarGeradorLocal({ python: process.execPath, modelo: pastaInexistente });
  const { api, esperar, arquivo } = await ambiente(t, { gerar });
  await api('gerar', { licao: LICAO, quantidade: 1 });
  assert.match((await esperar(['erro'])).mensagem, /Modelo local ou Python ausente/);
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
});

test('processo falso é carregado sob demanda e encerrado no cancelamento', async t => {
  const pastaModelo = await mkdtemp(join(tmpdir(), 'nexa-licoes-processo-falso-'));
  t.after(() => rm(pastaModelo, { recursive: true, force: true }));
  const marcador = join(pastaModelo, 'iniciado');
  const executavel = join(pastaModelo, 'python-falso');
  await writeFile(join(pastaModelo, 'config.json'), '{}');
  // Mesmo processo que o servidor sinaliza: script simples, sem Python/MLX.
  const script = 'require("node:fs").writeFileSync(' + JSON.stringify(marcador) + ', "iniciado"); setInterval(() => {}, 1000);';
  await writeFile(executavel, '#!/bin/sh\nexec "' + process.execPath + '" -e \'' + script + '\'\n', { mode: 0o700 });
  const gerar = criarGeradorLocal({ python: executavel, modelo: pastaModelo });
  const { api, esperar, arquivo } = await ambiente(t, { gerar });
  await assert.rejects(stat(marcador), { code: 'ENOENT' });
  await api('gerar', { licao: LICAO, quantidade: 1 });
  let iniciou = false;
  for (let i = 0; i < 100; i++) {
    try { await stat(marcador); iniciou = true; break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(iniciou, true);
  await api('cancelar', {});
  assert.equal((await esperar(['cancelado'])).estado, 'cancelado');
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
});

test('JSON inválido do gerador falso nunca entra na fila de revisão', async t => {
  const gerar = async () => ({ casos: [{ conversa: 'inválida' }], modelo_aberto: 'falso', versao: '1' });
  const { api, esperar, arquivo } = await ambiente(t, { gerar });
  await api('gerar', { licao: LICAO, quantidade: 1 });
  assert.match((await esperar(['erro'])).mensagem, /Resposta do modelo recusada/);
  await assert.rejects(stat(arquivo), { code: 'ENOENT' });
});
