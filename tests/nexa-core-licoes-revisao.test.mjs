import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { iniciarServidor } from '../tools/core-licoes/servidor.mjs';
import { chaveConsulta, consultasInventadas, prepararRevisao, registroRevisao, resumirRevisoes } from '../tools/core-licoes/revisao.mjs';

const uid = '11111111-1111-4111-8111-111111111111';
const consultas = await consultasInventadas();
const campos = item => Object.fromEntries(Object.entries(item.campos).map(([n, c]) => [n, c.atual]));

async function comServidor(fn, { semTranscricao } = {}) {
  const pasta = mkdtempSync(join(tmpdir(), 'nexa-revisao-')), pedidos = [];
  const buscar = async (url, opcoes) => {
    pedidos.push({ url: decodeURIComponent(url), ...opcoes });
    const corpo = url.includes('/token') ? { access_token: 'segredo-do-token', user: { id: uid } }
      : url.includes('nexa_transcricoes') ? (semTranscricao ? [] : consultas.filter(c => c.transcricao).map(c => ({ consulta: c.id, texto: c.transcricao })))
        : consultas.map(c => ({ id: c.id, created_at: c.quando, fields: c.fields, original: c.original }));
    return { ok: true, json: async () => corpo };
  };
  const app = await iniciarServidor({ pasta, fetch: buscar });
  const api = async (rota, dados) => {
    const r = await fetch(app.url + 'api/revisao/' + rota, dados ? { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: app.origem }, body: JSON.stringify(dados) } : {});
    return { status: r.status, corpo: await r.json() };
  };
  try { await fn({ api, pasta, pedidos, app }); } finally { await app.fechar(); rmSync(pasta, { recursive: true }); }
}
const login = { email: 'medico@example.invalid', senha: 'senha-inventada' };

test('corrige, aprova, reprova e lembra o que já foi revisado', () => comServidor(async ({ api, pasta, pedidos }) => {
  let v = (await api('entrar', { ...login })).corpo;
  assert.equal(v.total, 3);
  assert.match(v.atual.transcricao, /levotiroxina/);
  const certo = campos(v.atual);
  v = (await api('decidir', { chave: v.atual.chave, acao: 'guardar', campos: { ...certo, medicacoes: 'LEVOTIROXINA 50' } })).corpo;
  v = (await api('decidir', { chave: v.atual.chave, acao: 'guardar', campos: campos(v.atual) })).corpo;
  v = (await api('decidir', { chave: v.atual.chave, acao: 'reprovar' })).corpo;
  assert.equal(v.etapa, 'fim');
  assert.deepEqual([v.corrigidas, v.certas, v.reprovadas], [1, 1, 1]);
  const arquivo = join(pasta, 'revisoes.jsonl'), bruto = readFileSync(arquivo, 'utf8'), linhas = bruto.trim().split('\n').map(l => JSON.parse(l));
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  assert.deepEqual(linhas[0].correcoes, { medicacoes: { nexa: 'LEVOU TIROXINA 50', antes: 'LEVOU TIROXINA 50', depois: 'LEVOTIROXINA 50' } });
  assert.deepEqual(linhas[0].erros.map(e => e.campo), ['medicacoes']);
  assert.ok(linhas.every(l => l.elegivel_treino === false && l.elegivel_prova === false && l.elegivel_avaliacao === false));
  assert.deepEqual(linhas[2].correcoes, undefined);
  assert.doesNotMatch(bruto, /LEGENDAS|inventada-|segredo-do-token|senha-inventada|medico@example/);
  assert.ok(!existsSync(join(pasta, 'casos.jsonl')));
  assert.doesNotMatch(readFileSync(join(pasta, 'resumo-revisoes.json'), 'utf8'), /TIROXINA|consulta"/);
  assert.ok(pedidos.filter(p => p.url.includes('/rest/')).every(p => p.method === 'GET'), 'nunca escreve no NEXA');
  v = (await api('entrar', { ...login })).corpo;
  assert.deepEqual([v.etapa, v.total], ['fim', 0]);
}));

test('voltar troca a decisão sem apagar a anterior; pular deixa para a próxima vez', () => comServidor(async ({ api, pasta }) => {
  let v = (await api('entrar', { ...login })).corpo;
  const primeira = v.atual.chave;
  await api('decidir', { chave: primeira, acao: 'reprovar' });
  v = (await api('voltar', {})).corpo;
  assert.equal(v.atual.chave, primeira);
  assert.equal(v.atual.decisao, 'reprovada');
  v = (await api('decidir', { chave: primeira, acao: 'guardar', campos: campos(v.atual) })).corpo;
  assert.deepEqual([v.certas, v.reprovadas], [1, 0]);
  await api('pular', { chave: v.atual.chave });
  const linhas = readFileSync(join(pasta, 'revisoes.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(linhas.map(l => l.situacao), ['reprovada', 'certa']);
  assert.equal(resumirRevisoes(linhas).revisadas, 'menos de 3');
  assert.equal((await api('entrar', { ...login })).corpo.total, 2);
}));

test('consultas inventadas não deixam nada guardado', () => comServidor(async ({ api, pasta, pedidos }) => {
  const v = (await api('experimentar', {})).corpo;
  assert.equal(v.inventado, true);
  await api('decidir', { chave: v.atual.chave, acao: 'guardar', campos: campos(v.atual) });
  assert.ok(!existsSync(join(pasta, 'revisoes.jsonl')));
  assert.equal(pedidos.length, 0);
}));

test('sem transcrição guardada a revisão continua possível, e decisão atrasada é recusada', () => comServidor(async ({ api }) => {
  const v = (await api('entrar', { ...login })).corpo;
  assert.equal(v.atual.transcricao, '');
  const r = await api('decidir', { chave: 'f'.repeat(64), acao: 'reprovar' });
  assert.equal(r.status, 400);
  assert.equal((await api('decidir', { chave: v.atual.chave, acao: 'guardar', campos: { hda: 'x' } })).status, 400);
  assert.equal((await api('estado')).corpo.posicao, 1);
}, { semTranscricao: true }));

test('a correção feita no atendimento conta como erro; a avaliação não', () => {
  const base = consultas[0];
  const [item] = prepararRevisao([{ ...base, fields: { ...base.fields, alergias: 'DIPIRONA E PENICILINA' } }]);
  const r = registroRevisao(item, { acao: 'guardar', campos: campos(item) });
  assert.equal(r.situacao, 'certa');
  assert.deepEqual(r.erros, [{ campo: 'alergias', tipo: 'faltou' }]);
  assert.equal(r.consulta, chaveConsulta(base.id));
});
