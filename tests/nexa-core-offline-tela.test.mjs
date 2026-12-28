import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { setTimeout as esperar } from 'node:timers/promises';
import vm from 'node:vm';
import { criarTela, LIMITE_AUDIO } from '../tools/core-offline/tela/servidor.mjs';
import { configurar } from '../tools/core-offline/ensaio.mjs';
import { fazerWav } from '../tools/core-offline/wav.mjs';
import { VOICE_TEST_FIELDS, VOICE_TEST_STAGES, validateVoiceTest } from '../core/schemas/radar-record.mjs';
import { prepararFalsosFatos, pcmFalso } from './helpers/core-offline.mjs';
import { processoFalso } from './helpers/core-offline-tela.mjs';

const origem = 'http://127.0.0.1:12345';
const host = '127.0.0.1:12345';
const notas = Object.fromEntries(VOICE_TEST_FIELDS.map(k => [k, 'certo']));
const wav = () => fazerWav(pcmFalso([1000, 1000]));

// Exercita o handler HTTP real, sem abrir socket no Mac.
function pedir(app, url, { method = 'GET', headers = {}, body = [] } = {}) {
  const req = Readable.from(Array.isArray(body) ? body : [body]);
  Object.assign(req, { method, url, headers: { host, ...headers } });
  const res = new EventEmitter();
  return new Promise(resolve => {
    res.writeHead = (status, headers) => Object.assign(res, { status, headers });
    res.end = dados => {
      res.body = dados;
      setImmediate(() => { res.emit('finish'); resolve(res); });
    };
    app.servidor.emit('request', req, res);
  });
}
async function preparar(t, opcoes = {}) {
  const raiz = fs.mkdtempSync(join(tmpdir(), 'nexa-tela-teste-'));
  const modelos = join(raiz, 'modelos'), temporaria = join(raiz, 'tmp'), pasta = join(raiz, 'licoes');
  fs.mkdirSync(modelos); fs.mkdirSync(temporaria);
  const cfg = configurar(prepararFalsosFatos(modelos));
  const app = criarTela({ pasta, temporaria, configurarModelos: () => cfg, processar: processoFalso, ...opcoes });
  t.after(async () => { await app.fechar(); fs.rmSync(raiz, { recursive: true, force: true }); });
  const url = new URL(app.endereco(origem)).pathname;
  const abrir = await pedir(app, url);
  assert.equal(abrir.status, 303);
  const cookie = abrir.headers['Set-Cookie'].split(';')[0];
  const get = (rota, headers) => pedir(app, rota, { headers: { cookie, ...headers } });
  const post = (rota, dados, headers = {}) => pedir(app, rota, { method: 'POST',
    headers: { cookie, origin: origem, 'content-type': 'application/json', ...headers }, body: Buffer.from(JSON.stringify(dados)) });
  const enviar = (body = wav(), headers = {}) => pedir(app, '/api/gravar', { method: 'POST', body, headers: {
    cookie, origin: origem, 'content-type': 'audio/wav', 'x-consulta-ficticia': '1', 'x-somente-texto': '1', ...headers,
  } });
  const estado = async () => JSON.parse((await get('/api/estado')).body);
  return { app, abrir, url, cookie, get, post, enviar, estado, pasta, temporaria };
}
async function aguardar(estado, alvo) {
  for (let i = 0; i < 200; i++) {
    const r = await estado();
    if (r.estado === alvo) return r;
    if (r.estado === 'erro' && alvo !== 'erro') assert.fail(r.mensagem);
    await esperar(25);
  }
  assert.fail('Tempo de teste excedido');
}
test('token de uso único, cookie HttpOnly, Host, Origin, CSP e rota fechada', async t => {
  const { app, abrir, url, get, post } = await preparar(t);
  assert.equal(abrir.headers.Location, '/');
  assert.match(abrir.headers['Set-Cookie'], /HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(abrir.headers['Set-Cookie'], new RegExp(url.slice(1)));
  assert.equal((await pedir(app, url)).status, 403);
  assert.equal((await pedir(app, '/')).status, 403);
  assert.equal((await get('/', { host: 'localhost:12345' })).status, 403);
  assert.equal((await get('/', { origin: 'https://example.invalid' })).status, 403);
  assert.equal((await post('/api/apagar', {}, { origin: undefined })).status, 403);
  assert.equal((await post('/api/apagar', {}, { origin: 'https://example.invalid' })).status, 403);
  assert.equal((await get('/../ensaio.mjs')).status, 404);
  const pagina = await get('/');
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers['Content-Security-Policy'], /default-src 'none'.*connect-src 'self'/);
  assert.match(pagina.headers['Cache-Control'], /no-store/);
});
test('limite, confirmação, WAV vazio, configuração ausente, sem pasta de áudio', async t => {
  const { enviar, temporaria } = await preparar(t, { configurarModelos: () => { throw Error('ausente'); } });
  assert.equal((await enviar(wav(), { 'x-consulta-ficticia': '0' })).status, 400);
  assert.equal((await enviar(wav(), { 'content-length': LIMITE_AUDIO + 1 })).status, 413);
  assert.equal((await enviar([Buffer.alloc(LIMITE_AUDIO), Buffer.alloc(1)])).status, 413);
  assert.match((await enviar(fazerWav(Buffer.alloc(32000)))).body, /vazia/);
  assert.match((await enviar(Buffer.from('inválido'))).body, /inválida/);
  assert.match((await enviar()).body, /Modelo local ausente/);
  assert.deepEqual(fs.readdirSync(temporaria), []);
});
test('fluxo real com processos falsos, prova, contagens sem texto, guarda opcional, limpeza e colisão', async t => {
  const { enviar, estado, post, pasta, temporaria } = await preparar(t);
  assert.equal((await enviar()).status, 200);
  assert.equal((await enviar()).status, 409);
  const r = await aguardar(estado, 'pronto');
  assert.deepEqual(Object.keys(r.tempos), VOICE_TEST_STAGES);
  assert.match(r.resultado.prontuario.hda, /dor no peito/i);
  assert.ok(r.resultado.frases.some(f => f.provas.some(p => p.includes('dor no peito'))));
  assert.deepEqual(fs.readdirSync(temporaria), []);
  assert.equal(fs.existsSync(pasta), false);
  assert.equal((await post('/api/guardar', { notas })).status, 400);
  assert.equal((await post('/api/avaliar', { notas: { ...notas, hda: 'texto privado' } })).status, 400);
  assert.equal((await post('/api/avaliar', { notas, nome: 'texto privado', transcricao: 'texto privado' })).status, 200);
  const arquivos = fs.readdirSync(pasta);
  assert.equal(arquivos.length, 1);
  assert.match(arquivos[0], /^teste-voz-\d{4}-\d{2}-\d{2}-\d{4}\.json$/);
  const conteudo = fs.readFileSync(join(pasta, arquivos[0]), 'utf8'), registro = JSON.parse(conteudo);
  assert.equal(validateVoiceTest(registro).ok, true);
  assert.doesNotMatch(conteudo, /dor no peito|texto privado|levotiroxina|transcricao_sha256/);
  assert.deepEqual(registro.por_campo.hda, { certo: 1, faltou: 0, errado: 0 });
  assert.equal(registro.somente_texto, true);
  assert.equal(fs.statSync(join(pasta, arquivos[0])).mode & 0o777, 0o600);
  await post('/api/avaliar', { notas });
  assert.equal(fs.readdirSync(pasta).length, 1);
  assert.equal((await post('/api/guardar', { notas, ficticia: true })).status, 200);
  const dir = join(pasta, 'ficticias');
  const fic = JSON.parse(fs.readFileSync(join(dir, fs.readdirSync(dir)[0])));
  assert.equal(fic.sintetico, true); assert.equal(fic.elegivel_treino, false);
  assert.equal(validateVoiceTest(fic.notas).ok, true);
  assert.equal(fic.auditoria, undefined);
  assert.match(fic.transcricao, /dor no peito/);
  assert.equal((await post('/api/apagar', {})).status, 200);
  assert.equal((await estado()).resultado, null);
  assert.equal((await enviar(wav(), { 'x-somente-texto': '0' })).status, 200);
  await aguardar(estado, 'pronto');
  await post('/api/avaliar', { notas });
  assert.equal(fs.readdirSync(pasta).filter(n => n.endsWith('.json')).length, 2);
  assert.equal(fs.readFileSync(join(pasta, arquivos[0]), 'utf8'), conteudo);
});
test('falha, apagar durante trabalho, sair e inatividade limpam os temporários', async t => {
  let caminho, rodada = 0;
  const { app, enviar, estado, post, temporaria } = await preparar(t, { processar: async ({ pasta }, _, { signal }) => {
    caminho = pasta;
    assert.equal(fs.statSync(pasta).mode & 0o777, 0o700);
    fs.writeFileSync(join(pasta, 'intermediario.txt'), 'inventado');
    if (++rodada === 1) throw Error('falha simulada');
    await new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    throw Error('interrompido');
  }, inatividadeMs: 200 });
  await enviar(); await aguardar(estado, 'erro');
  assert.equal(fs.existsSync(caminho), false);
  await enviar(); await aguardar(estado, 'processando');
  assert.equal((await post('/api/apagar', {})).status, 200);
  assert.deepEqual(fs.readdirSync(temporaria), []);
  await enviar(); await aguardar(estado, 'processando');
  await post('/api/sair', {});
  await app.fechar();
  assert.deepEqual(fs.readdirSync(temporaria), []);
});
test('inatividade encerra mesmo com consultas de progresso', async t => {
  const { get } = await preparar(t, { inatividadeMs: 75 });
  await esperar(40); await get('/api/estado');
  await esperar(70);
  assert.equal((await get('/api/estado')).status, 403);
});
test('apagar mata worker e seu processo filho bloqueado antes de limpar', async t => {
  let caminho;
  const { enviar, post, temporaria } = await preparar(t, { processar: (pedido, progresso, opcoes) => {
    caminho = pedido.pasta;
    fs.writeFileSync(join(caminho, 'bloquear'), '');
    return processoFalso(pedido, progresso, opcoes);
  } });
  await enviar();
  let pid;
  for (let i = 0; i < 200 && !pid; i++) {
    try { pid = Number(fs.readFileSync(join(caminho, 'pid'), 'utf8')); }
    catch { await esperar(10); }
  }
  assert.ok(pid > 0);
  assert.doesNotThrow(() => process.kill(pid, 0));
  assert.equal((await post('/api/apagar', {})).status, 200);
  assert.deepEqual(fs.readdirSync(temporaria), []);
  // O sistema pode demorar alguns instantes para recolher o PID órfão.
  for (let i = 0; i < 100; i++) {
    try { process.kill(pid, 0); } catch (e) { assert.equal(e.code, 'ESRCH'); return; }
    await esperar(10);
  }
  assert.fail('Processo filho permaneceu ativo');
});

test('PCM do AudioWorklet converte 48 e 44,1 kHz, entrega mono e limita 8 minutos', () => {
  for (const sampleRate of [48000, 44100, 16000]) {
    const mensagens = []; let Captura;
    vm.runInNewContext(fs.readFileSync(new URL('../tools/core-offline/tela/pcm.js', import.meta.url), 'utf8'), {
      AudioWorkletProcessor: class { port = { postMessage: m => mensagens.push(m) }; },
      registerProcessor: (_, classe) => { Captura = classe; }, sampleRate,
    });
    const c = new Captura();
    for (let i = 0; i < sampleRate / 100; i++) c.process([[new Float32Array(1).fill(.5)]]);
    c.terminar();
    assert.equal(mensagens[0].pcm.length, 160);
    assert.ok(mensagens[0].pcm.every(x => Math.abs(x - 16384) <= 1));
    assert.equal(mensagens.at(-1).fim, true);
    const limite = new Captura();
    limite.total = 480 * 16000 - 1;
    assert.equal(limite.process([[new Float32Array(4).fill(.5)]]), false);
    assert.equal(limite.total, 480 * 16000);
  }
});

test('pergunta sem papel não vira afirmação na conferência das negativas', async () => {
  const { negativas } = await import('../tools/core-texto-local/ajustar.mjs');
  const o = { hda: 'Nega febre.', alergias: '' };
  assert.deepEqual(negativas(o, 'Febre?\nNão tive.'), []);
  assert.deepEqual(negativas(o, 'INCERTO: Febre?\nINCERTO: Não tive.'), []);
  assert.equal(negativas(o, 'Febre?\nTive ontem.').length, 1);
  assert.equal(negativas(o, 'INCERTO: Febre?\nINCERTO: Tive ontem.').length, 1);
});
