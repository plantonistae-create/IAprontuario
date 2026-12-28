'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const core = require('../nexa-gravador-core.js');

async function preparar({ pareado = true, gravando = true } = {}) {
  let tempo = 1000;
  const agora = () => tempo;
  const sessoes = core.criarSessoes({ agora, crypto: webcrypto });
  const dados = { conta: 'conta-ficticia-A', atendimento: 'atendimento-ficticio-A' };
  const convite = await sessoes.criar(dados);
  const contexto = { ...dados, sessao: convite.sessao, gravador: 'celular-ficticio-A' };
  if (pareado) await sessoes.parear(contexto, convite.codigo);
  if (gravando && pareado) {
    sessoes.registrarConsentimento(contexto, { id: 'consentimento-ficticio', em: agora(), concedido: true });
    sessoes.iniciar(contexto);
  }
  return { sessoes, contexto, convite, agora, avancar: ms => { tempo += ms; } };
}

function fluxo(f) {
  const emissor = core.criarEmissor({ ...f, crypto: webcrypto });
  const receptor = core.criarReceptor(f);
  return { emissor, receptor };
}

test('código aleatório com cinco minutos, descartável e sem hash na visão pública', async () => {
  const f = await preparar({ pareado: false });
  const { sessoes, contexto, convite, avancar } = f;
  assert.match(convite.codigo, /^[0-9a-f]{32}$/);
  assert.equal(convite.estado, 'aguardando');
  assert.equal(convite.codigoExpiraEm - f.agora(), 300000);
  assert.equal('codigo' in sessoes.consultar(contexto), false);
  assert.equal('codigoHash' in sessoes.consultar(contexto), false);
  avancar(299999);
  const pareada = await sessoes.parear(contexto, convite.codigo);
  assert.equal(pareada.estado, 'pareado');
  await assert.rejects(sessoes.parear(contexto, convite.codigo), /codigo_invalido/);
  const outra = await preparar({ pareado: false });
  assert.notEqual(outra.convite.codigo, convite.codigo);
  outra.avancar(300000);
  await assert.rejects(outra.sessoes.parear(outra.contexto, outra.convite.codigo), /sessao_finalizada/);
  assert.equal(outra.sessoes.consultar(outra.contexto).estado, 'expirado');
  await outra.sessoes.criar(outra.contexto);
});

test('duas tentativas simultâneas de criação ou consumo têm um único vencedor', async () => {
  const sessoes = core.criarSessoes({ crypto: webcrypto });
  const dados = { conta: 'conta-ficticia', atendimento: 'atendimento-ficticio' };
  const criacoes = await Promise.allSettled([sessoes.criar(dados), sessoes.criar(dados)]);
  assert.equal(criacoes.filter(r => r.status === 'fulfilled').length, 1);
  const convite = criacoes.find(r => r.status === 'fulfilled').value;
  const base = { ...dados, sessao: convite.sessao };
  const pares = await Promise.allSettled(['celular-A', 'celular-B'].map(gravador =>
    sessoes.parear({ ...base, gravador }, convite.codigo)));
  assert.equal(pares.filter(r => r.status === 'fulfilled').length, 1);
  const vencedor = pares.find(r => r.status === 'fulfilled').value.gravador;
  const perdedor = vencedor === 'celular-A' ? 'celular-B' : 'celular-A';
  assert.throws(() => sessoes.bater({ ...base, gravador: perdedor }), /gravador_invalido/);
});

test('consentimento registrado é obrigatório, pausa e revogação encerram autorização', async () => {
  const { sessoes, contexto, agora } = await preparar({ gravando: false });
  assert.throws(() => sessoes.iniciar(contexto), /consentimento_obrigatorio/);
  assert.throws(() => sessoes.registrarConsentimento(contexto, { id: 'teste', em: agora(), concedido: false }), /consentimento_invalido/);
  sessoes.registrarConsentimento(contexto, { id: 'teste', em: agora(), concedido: true });
  assert.equal(sessoes.iniciar(contexto).estado, 'gravando');
  const { emissor } = fluxo({ sessoes, contexto, agora });
  assert.equal(sessoes.pausar(contexto).estado, 'pausado');
  assert.throws(() => emissor.frase('Frase inventada.'), /estado_invalido/);
  assert.equal(sessoes.iniciar(contexto).estado, 'gravando');
  assert.equal(sessoes.revogar(contexto).estado, 'revogado');
  assert.throws(() => sessoes.bater(contexto), /sessao_finalizada/);
  await sessoes.criar(contexto);
});

test('isolamento de conta e de gravador ativo', async () => {
  const { sessoes, contexto, convite } = await preparar({ pareado: false });
  const intruso = { ...contexto, conta: 'outra-conta-ficticia' };
  await assert.rejects(sessoes.parear(intruso, convite.codigo), /sessao_invalida/);
  assert.throws(() => sessoes.consultar(intruso), /sessao_invalida/);
  await assert.rejects(sessoes.criar(contexto), /gravador_ativo/);
  await sessoes.parear(contexto, convite.codigo);
  await assert.rejects(sessoes.parear({ ...contexto, gravador: 'segundo-celular' }, convite.codigo), /codigo_invalido/);
  assert.throws(() => sessoes.bater({ ...contexto, gravador: 'segundo-celular' }), /gravador_invalido/);
  assert.equal((await sessoes.criar(intruso)).estado, 'aguardando');
});

test('perda, repetição, ordem invertida e cauda perdida; texto preservado literalmente', async () => {
  const f = await preparar();
  const { emissor, receptor } = fluxo(f);
  const frases = ['  Alfa sintético.  ', 'Beta inventado.', 'Alfa sintético.', 'Última frase.'].map(t => emissor.frase(t));
  assert.deepEqual(Object.keys(frases[0]), ['versao', 'sessao', 'seq', 'id', 'texto', 'em']);
  assert.equal(new Set(frases.map(frase => frase.id)).size, 4);
  const terceira = receptor.receber(frases[2], f.contexto);
  assert.deepEqual(terceira, { confirmada: 0, faltam: [{ de: 1, ate: 2 }], novas: [] });
  assert.deepEqual(receptor.receber(frases[2], f.contexto), terceira);
  const anuncio = receptor.anunciarUltima(emissor.ultima(), f.contexto);
  assert.deepEqual(anuncio.faltam, [{ de: 1, ate: 2 }, { de: 4, ate: 4 }]);
  assert.deepEqual(emissor.reenviar(anuncio.faltam), [frases[0], frases[1], frases[3]]);
  assert.deepEqual(receptor.receber(frases[1], f.contexto).novas, []);
  assert.deepEqual(receptor.receber(frases[0], f.contexto).novas, frases.slice(0, 3));
  assert.deepEqual(receptor.receber(frases[3], f.contexto), { confirmada: 4, faltam: [], novas: [frases[3]] });
  assert.deepEqual(receptor.receber(frases[0], f.contexto).novas, []);
  assert.throws(() => receptor.receber({ ...frases[0], texto: 'adulterado' }, f.contexto), /frase_conflitante/);
  assert.throws(() => receptor.receber({ ...frases[0], seq: 5 }, f.contexto), /frase_conflitante/);
  assert.equal(receptor.estado().confirmada, 4);
  assert.deepEqual(receptor.confirmadasDesde(1, f.contexto), frases.slice(1));
});

test('batimento cai em 20 segundos, reconexão mantém fila, sequência e lacunas', async () => {
  const f = await preparar();
  const { sessoes, contexto, avancar } = f;
  const { emissor, receptor } = fluxo(f);
  const primeira = emissor.frase('Primeira frase fictícia.');
  const segunda = emissor.frase('Segunda frase fictícia.');
  receptor.receber(segunda, contexto);
  avancar(19999);
  assert.equal(sessoes.consultar(contexto).conectado, true);
  avancar(1);
  assert.equal(sessoes.consultar(contexto).estado, 'pausado');
  assert.equal(sessoes.consultar(contexto).conectado, false);
  assert.throws(() => receptor.receber(primeira, contexto), /gravacao_indisponivel/);
  assert.equal(sessoes.bater(contexto).estado, 'pausado');
  const faltam = receptor.anunciarUltima(emissor.ultima(), contexto).faltam;
  assert.deepEqual(emissor.reenviar(faltam), [primeira]);
  assert.deepEqual(receptor.receber(primeira, contexto).novas, [primeira, segunda]);
  assert.throws(() => core.criarEmissor(f), /papel_ja_reservado/);
  assert.throws(() => core.criarReceptor(f), /papel_ja_reservado/);
  sessoes.iniciar(contexto);
  assert.equal(emissor.frase('Terceira frase fictícia.').seq, 3);
});

test('troca de atendimento encerra sessão e bloqueia frases antigas, inclusive após novo pareamento', async () => {
  const f = await preparar();
  const { sessoes, contexto } = f;
  const { emissor, receptor } = fluxo(f);
  const antiga = emissor.frase('Frase do atendimento fictício A.');
  const atendimento = 'atendimento-ficticio-B';
  assert.throws(() => receptor.receber(antiga, { ...contexto, atendimento }), /contexto_invalido/);
  assert.throws(() => receptor.receber({ ...antiga, sessao: 'outra-sessao' }, contexto), /sessao_invalida/);
  assert.equal(sessoes.trocarAtendimento(contexto.conta, atendimento).estado, 'encerrado');
  assert.throws(() => receptor.receber(antiga, contexto), /sessao_finalizada/);
  assert.throws(() => receptor.confirmadasDesde(0, contexto), /sessao_finalizada/);
  assert.throws(() => emissor.frase('Tardia.'), /sessao_finalizada/);
  const convite = await sessoes.criar({ conta: contexto.conta, atendimento });
  const novo = { ...contexto, atendimento, sessao: convite.sessao };
  await sessoes.parear(novo, convite.codigo);
  sessoes.registrarConsentimento(novo, { id: 'novo-teste', em: f.agora(), concedido: true });
  sessoes.iniciar(novo);
  const novoReceptor = core.criarReceptor({ sessoes, contexto: novo });
  assert.throws(() => novoReceptor.receber(antiga, novo), /sessao_invalida/);
  assert.equal(novoReceptor.estado().confirmada, 0);
});

test('troca durante a criação assíncrona cancela convite antigo', async () => {
  const sessoes = core.criarSessoes({ crypto: webcrypto });
  const criacao = sessoes.criar({ conta: 'teste', atendimento: 'A' });
  sessoes.trocarAtendimento('teste', 'B');
  await assert.rejects(criacao, /atendimento_invalido/);
  assert.equal((await sessoes.criar({ conta: 'teste', atendimento: 'B' })).estado, 'aguardando');
});

test('sessão tem expiração definitiva mesmo com batimento', async () => {
  const f = await preparar();
  f.avancar(core.VALIDADE_SESSAO_MS);
  assert.throws(() => f.sessoes.bater(f.contexto), /sessao_finalizada/);
  assert.equal(f.sessoes.consultar(f.contexto).estado, 'expirado');
});

async function canais(sessao, crypto = webcrypto) {
  const [celular, computador] = await Promise.all([core.criarChaves({ crypto }), core.criarChaves({ crypto })]);
  const c = await celular.estabelecer({ sessao, papel: 'celular', publicaRemota: computador.publica,
    impressaoEsperada: computador.impressao });
  const d = await computador.estabelecer({ sessao, papel: 'computador', publicaRemota: celular.publica,
    impressaoEsperada: celular.impressao });
  return { c, d, celular, computador };
}

test('ECDH/AES-GCM entre aparelhos preserva envelope e rejeita texto, seq, sessão ou IV adulterados', async () => {
  const f = await preparar();
  const { emissor, receptor } = fluxo(f);
  const { sessao } = f.contexto;
  const { c, d } = await canais(sessao);
  const frase = emissor.frase('Frase completamente inventada: ação.');
  const pacote = await c.cifrar(frase);
  assert.equal('texto' in pacote, false);
  assert.deepEqual(await d.decifrar(pacote), frase);
  assert.deepEqual(receptor.receber(await d.decifrar(pacote), f.contexto).novas, [frase]);
  const alterar = hex => (hex[0] === '0' ? '1' : '0') + hex.slice(1);
  await assert.rejects(d.decifrar({ ...pacote, cifra: alterar(pacote.cifra) }));
  await assert.rejects(d.decifrar({ ...pacote, seq: pacote.seq + 1 }));
  await assert.rejects(d.decifrar({ ...pacote, sessao: 'sessao-falsa' }), /pacote_invalido/);
  await assert.rejects(d.decifrar({ ...pacote, iv: alterar(pacote.iv) }));
  const terceiro = await canais(sessao);
  await assert.rejects(terceiro.d.decifrar(pacote));
  assert.deepEqual(receptor.receber(await d.decifrar(pacote), f.contexto).novas, []);
});

test('chaves privadas e AES não exportáveis; impressão obrigatória, IVs únicos inclusive em reenvios concorrentes', async () => {
  const privadas = [];
  const aes = [];
  const crypto = {
    getRandomValues: webcrypto.getRandomValues.bind(webcrypto),
    subtle: {
      async generateKey(...args) {
        const par = await webcrypto.subtle.generateKey(...args);
        privadas.push(par.privateKey);
        return par;
      },
      async deriveKey(...args) {
        const key = await webcrypto.subtle.deriveKey(...args);
        aes.push(key);
        return key;
      },
      deriveBits: webcrypto.subtle.deriveBits.bind(webcrypto.subtle),
      digest: webcrypto.subtle.digest.bind(webcrypto.subtle),
      exportKey: webcrypto.subtle.exportKey.bind(webcrypto.subtle),
      importKey: webcrypto.subtle.importKey.bind(webcrypto.subtle),
      encrypt: webcrypto.subtle.encrypt.bind(webcrypto.subtle),
      decrypt: webcrypto.subtle.decrypt.bind(webcrypto.subtle)
    }
  };
  const f = await preparar();
  const { emissor } = fluxo(f);
  const { sessao } = f.contexto;
  const { c, d, celular, computador } = await canais(sessao, crypto);
  assert.equal(privadas.length, 2);
  for (const chave of privadas) {
    assert.equal(chave.extractable, false);
    await assert.rejects(webcrypto.subtle.exportKey('jwk', chave));
  }
  for (const chave of aes) assert.equal(chave.extractable, false);
  assert.deepEqual(Object.keys(celular), ['publica', 'impressao', 'estabelecer']);
  await assert.rejects(celular.estabelecer({ sessao, papel: 'celular', publicaRemota: computador.publica,
    impressaoEsperada: computador.impressao }), /chave_ja_usada/);
  const nova = await core.criarChaves({ crypto });
  await assert.rejects(nova.estabelecer({ sessao, papel: 'celular', publicaRemota: computador.publica,
    impressaoEsperada: celular.impressao }), /chave_nao_verificada/);
  const frase = emissor.frase('Texto de teste.');
  const pacotes = await Promise.all(Array.from({ length: 100 }, () => c.cifrar(frase)));
  assert.equal(new Set(pacotes.map(p => p.iv)).size, 100);
  assert.ok(pacotes.every(p => /^[0-9a-f]{24}$/.test(p.iv)));
  for (const pacote of pacotes) assert.deepEqual(await d.decifrar(pacote), frase);
});
