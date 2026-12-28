'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../nexa-gravador-core.js');
const { criarAdaptador } = require('../nexa-gravador-ui.js');
const criarMemoria = require('./helpers/gravador-memoria.js');

async function preparar({ parear = true, iniciar = true, consumir } = {}) {
  let tempo = 1000;
  const agora = () => tempo;
  const rede = criarMemoria({ agora, crypto: webcrypto });
  const frases = [];
  const chamadas = [];
  let emitir;
  const captura = {
    iniciar(callback) { chamadas.push('iniciar'); emitir = callback; },
    pausar() { chamadas.push('pausar'); },
    interromper() { chamadas.push('interromper'); }
  };
  const pc = criarAdaptador({
    papel: 'computador', transporte: rede.computador, conta: 'conta-ficticia',
    atendimento: 'opaco-A', agora, crypto: webcrypto,
    aoFrase: consumir || (frase => frases.push(frase))
  });
  const cel = criarAdaptador({
    papel: 'celular', transporte: rede.celular, gravador: 'cel-ficticio', nome: 'Celular de teste',
    captura, agora, crypto: webcrypto
  });
  await pc.abrir();
  const codigo = pc.visao().codigo;
  if (parear) {
    await cel.parear(codigo);
    pc.tick();
    if (iniciar) await cel.iniciar(true);
    pc.tick();
  }
  return { pc, cel, rede, frases, chamadas, captura, codigo,
    emitir: (...args) => emitir(...args), callback: () => emitir,
    avancar: ms => { tempo += ms; } };
}

test('flag precisa ser true estrito; scripts e DOM da aplicação permanecem sem referência', () => {
  const script = fs.readFileSync(require.resolve('../nexa-gravador-ui.js'), 'utf8');
  for (const flag of [undefined, false, 'true', 1, true]) {
    const caixa = { NEXA_GRAVADOR: flag, NexaGravadorCore: core };
    vm.runInNewContext(script, caixa);
    assert.equal(Boolean(caixa.NexaGravadorUI), flag === true);
  }
  for (const arquivo of ['index.html', 'sw.js']) {
    assert.doesNotMatch(fs.readFileSync(require.resolve('../' + arquivo), 'utf8'), /nexa-gravador-ui/i);
  }
});

test('convite curto, pareamento entre instâncias, nome e consentimento obrigatório', async () => {
  const f = await preparar({ parear: false });
  assert.equal(f.pc.visao().estado, 'aguardando');
  assert.match(f.codigo, /^\d{6}$/);
  await f.cel.parear('000000');
  assert.equal(f.cel.visao().estado, 'inicial');
  await f.cel.parear(f.codigo);
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'conectado');
  assert.equal(f.pc.visao().aparelho, 'Celular de teste');
  assert.equal(f.pc.visao().codigo, '');
  await f.cel.iniciar(false);
  assert.deepEqual(f.chamadas, []);
  assert.match(f.cel.visao().aviso, /consentimento/);
  await f.cel.iniciar(true);
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'gravando');
  assert.equal(f.cel.visao().consentido, true);
  assert.deepEqual(f.chamadas, ['iniciar']);
  await assert.rejects(f.rede.celular.parear({ codigo: f.codigo, gravador: 'outro' }));
});

test('frases fora de ordem, duplicatas e perda da cauda; recupera por intervalos', async () => {
  const f = await preparar();
  ['Um.', 'Dois.', 'Três.', 'Quatro.'].forEach(t => f.emitir(t));
  const pacotes = f.rede.fila.splice(0);
  f.rede.entregar(pacotes[2]);
  f.rede.entregar(pacotes[2]);
  assert.deepEqual(f.frases, []);
  assert.deepEqual(f.rede.fila[0].mensagem, { tipo: 'reenviar', faltam: [{ de: 1, ate: 2 }] });
  f.cel.tick();
  f.rede.esvaziar();
  assert.deepEqual(f.frases.map(x => x.texto), ['Um.', 'Dois.', 'Três.', 'Quatro.']);
  assert.deepEqual(f.frases.map(x => x.seq), [1, 2, 3, 4]);
  f.rede.entregar(pacotes[0]);
  assert.equal(f.frases.length, 4);
});

test('tempo só cresce durante captura e retoma explicitamente com callback novo', async () => {
  const f = await preparar();
  const antigo = f.callback();
  f.avancar(4200);
  assert.equal(f.cel.visao().tempoMs, 4200);
  await f.cel.pausar();
  f.avancar(3000);
  f.cel.tick();
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'pausado');
  assert.equal(f.cel.visao().tempoMs, 4200);
  assert.equal(antigo('Tardia.'), false);
  await f.cel.iniciar(false);
  f.avancar(1000);
  assert.equal(f.cel.visao().tempoMs, 5200);
  assert.equal(antigo('Tardia de outra captura.'), false);
  assert.equal(f.emitir('Nova.'), true);
  f.rede.esvaziar();
  assert.deepEqual(f.frases.map(x => x.texto), ['Nova.']);
});

test('queda de batimento pausa, bloqueia resultados tardios e recupera sem reiniciar sozinha', async () => {
  const f = await preparar();
  f.emitir('Frase pendente.');
  f.rede.fila.length = 0;
  f.rede.conectar(false);
  f.avancar(20000);
  f.pc.tick();
  f.cel.tick();
  assert.equal(f.pc.visao().estado, 'caiu');
  assert.equal(f.cel.visao().estado, 'caiu');
  assert.equal(f.emitir('Após queda.'), false);
  assert.deepEqual(f.chamadas, ['iniciar', 'interromper']);
  f.rede.conectar(true);
  f.avancar(5000);
  f.cel.tick();
  f.pc.tick();
  f.rede.esvaziar();
  assert.equal(f.pc.visao().estado, 'pausado');
  assert.equal(f.cel.visao().estado, 'pausado');
  assert.deepEqual(f.frases.map(x => x.texto), ['Frase pendente.']);
  await f.cel.encerrar();
  f.rede.esvaziar();
  f.pc.tick();
  assert.equal(f.pc.visao().filaConfirmada, true);
  assert.equal(f.pc.visao().interrupcaoCaptura, true);
  assert.match(f.pc.visao().aviso, /podem ter sido perdidos/);
});

test('encerrar no celular aguarda pausa, resultado final, lacunas e ACK', async () => {
  const f = await preparar();
  f.emitir('Primeira.');
  f.rede.fila.length = 0;
  let resolver;
  f.captura.pausar = () => new Promise(r => { resolver = r; });
  const fim = f.cel.encerrar();
  assert.equal(f.cel.visao().encerrando, true);
  assert.equal(f.cel.visao().estado, 'gravando');
  assert.equal(f.emitir('Resultado final.'), true);
  f.rede.esvaziar();
  assert.notEqual(f.cel.visao().estado, 'encerrado');
  resolver();
  await fim;
  assert.equal(f.cel.visao().estado, 'pausado');
  f.rede.esvaziar();
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'encerrado');
  assert.equal(f.cel.visao().estado, 'encerrado');
  assert.equal(f.pc.visao().filaConfirmada, true);
  assert.equal(f.cel.visao().filaConfirmada, true);
  assert.deepEqual(f.frases.map(x => x.texto), ['Primeira.', 'Resultado final.']);
});

test('Desconectar no computador pede pausa antes de finalizar e repete ACK perdido', async () => {
  const f = await preparar();
  f.emitir('Frase.');
  await f.pc.encerrar();
  f.rede.esvaziar();
  await Promise.resolve();
  assert.deepEqual(f.chamadas, ['iniciar', 'pausar']);
  // Entrega anúncios, mas perde a confirmação final.
  for (const item of f.rede.fila.splice(0)) f.rede.entregar(item);
  f.rede.fila.length = 0;
  assert.equal(f.cel.visao().estado, 'pausado');
  f.cel.tick();
  f.rede.esvaziar();
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'encerrado');
  assert.equal(f.frases.length, 1);
});

test('erro no consumidor impede ACK e permite retentar sem duplicar frases aceitas', async () => {
  const aceitas = [];
  let falhar = true;
  const f = await preparar({ consumir(frase) {
    if (frase.seq === 2 && falhar) throw new Error('falha fictícia');
    aceitas.push(frase.seq);
  } });
  f.emitir('Um.');
  f.emitir('Dois.');
  await f.cel.encerrar();
  f.rede.esvaziar();
  assert.equal(f.cel.visao().estado, 'pausado');
  assert.deepEqual(aceitas, [1]);
  falhar = false;
  f.cel.tick();
  f.rede.esvaziar();
  assert.deepEqual(aceitas, [1, 2]);
  assert.equal(f.cel.visao().estado, 'encerrado');
});

test('troca de atendimento bloqueia mensagens tardias e permite nova sessão', async () => {
  const f = await preparar();
  f.emitir('Antiga.');
  const antiga = f.rede.fila.shift();
  f.pc.trocarAtendimento('opaco-B');
  f.rede.entregar(antiga);
  f.cel.tick();
  assert.equal(f.cel.visao().estado, 'encerrado');
  assert.equal(f.pc.visao().estado, 'encerrado');
  assert.equal(f.pc.visao().filaConfirmada, false);
  assert.equal(f.cel.visao().filaConfirmada, false);
  assert.equal(f.emitir('Após troca.'), false);
  assert.deepEqual(f.frases, []);
  await f.pc.abrir();
  await f.cel.parear(f.pc.visao().codigo);
  await f.cel.iniciar(true);
  f.rede.entregar(antiga);
  f.emitir('Nova.');
  f.rede.esvaziar();
  assert.deepEqual(f.frases.map(x => [x.seq, x.texto]), [[1, 'Nova.']]);
});

test('troca durante criação assíncrona não deixa convite antigo visível', async () => {
  const f = await preparar({ parear: false });
  await f.pc.encerrar();
  const criando = f.pc.abrir();
  f.pc.trocarAtendimento('opaco-B');
  await criando;
  assert.equal(f.pc.visao().codigo, '');
  await f.pc.abrir();
  assert.equal(f.pc.visao().estado, 'aguardando');
});

test('encerrar antes de iniciar ou consentir fecha com zero frases', async () => {
  const f = await preparar({ iniciar: false });
  await f.cel.encerrar();
  f.rede.esvaziar();
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'encerrado');
  assert.deepEqual(f.chamadas, []);
});

test('convite expira, expiração de sessão interrompe captura', async () => {
  const f = await preparar({ parear: false });
  f.avancar(core.VALIDADE_CODIGO_MS);
  f.pc.tick();
  assert.equal(f.pc.visao().estado, 'expirado');
  await f.cel.parear(f.codigo);
  assert.equal(f.cel.visao().estado, 'inicial');
  const g = await preparar();
  g.avancar(core.VALIDADE_SESSAO_MS);
  g.cel.tick();
  assert.equal(g.cel.visao().estado, 'expirado');
  assert.deepEqual(g.chamadas, ['iniciar', 'interromper']);
});

test('falha ao drenar impede encerramento normal', async () => {
  const f = await preparar();
  f.captura.pausar = () => { throw new Error('falha fictícia'); };
  await f.cel.encerrar();
  f.rede.esvaziar();
  assert.equal(f.cel.visao().estado, 'pausado');
  assert.match(f.cel.visao().aviso, /Falha ao finalizar/);
  assert.equal(f.cel.visao().encerrando, true);
});

test('troca durante pausa assíncrona rejeita resultado tardio e não anuncia fim para novo atendimento', async () => {
  const f = await preparar();
  let resolver;
  f.captura.pausar = () => new Promise(r => { resolver = r; });
  const fim = f.cel.encerrar();
  const antigo = f.callback();
  f.pc.trocarAtendimento('opaco-B');
  assert.equal(antigo('Resultado de sessão encerrada.'), false);
  resolver();
  await fim;
  f.rede.esvaziar();
  assert.equal(f.cel.visao().estado, 'encerrado');
  assert.deepEqual(f.frases, []);
  assert.deepEqual(f.chamadas, ['iniciar', 'interromper']);
});

test('troca acionada pelo consumidor impede esvaziamento restante do atendimento anterior', async () => {
  const aceitas = [];
  const f = await preparar({ consumir(frase) {
    aceitas.push(frase.seq);
    f.pc.trocarAtendimento('opaco-B');
  } });
  f.emitir('Um.');
  f.emitir('Dois.');
  const [um, dois] = f.rede.fila.splice(0);
  f.rede.entregar(dois);
  f.rede.entregar(um);
  f.rede.esvaziar();
  assert.deepEqual(aceitas, [1]);
  assert.equal(f.pc.visao().estado, 'encerrado');
});

test('erro transitório de envio mantém frase na fila para anúncio e reenvio', async () => {
  const f = await preparar();
  const enviar = f.rede.celular.enviar;
  f.rede.celular.enviar = (contexto, mensagem) => {
    if (mensagem.tipo === 'frase') throw new Error('erro fictício');
    enviar(contexto, mensagem);
  };
  assert.equal(f.emitir('Frase em memória.'), true);
  f.rede.celular.enviar = enviar;
  f.cel.tick();
  f.rede.esvaziar();
  assert.deepEqual(f.frases.map(x => x.texto), ['Frase em memória.']);
});
