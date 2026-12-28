/* Base isolada do gravador remoto. Sem I/O de aplicação; relógio e WebCrypto injetáveis. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NexaGravadorCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSAO = 1;
  const VALIDADE_CODIGO_MS = 5 * 60 * 1000;
  const VALIDADE_SESSAO_MS = 12 * 60 * 60 * 1000;
  const LIMITE_BATIMENTO_MS = 20 * 1000;
  const TERMINAIS = new Set(['encerrado', 'expirado', 'revogado']);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });

  function exigir(condicao, erro) {
    if (!condicao) throw new Error(erro);
  }

  const identificador = valor => typeof valor === 'string' && valor.trim().length > 0;
  const inteiro = valor => Number.isSafeInteger(valor) && valor >= 0;
  const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');

  function deHex(valor, tamanho) {
    exigir(typeof valor === 'string' && /^(?:[0-9a-f]{2})+$/.test(valor), 'hex_invalido');
    if (tamanho !== undefined) exigir(valor.length === tamanho * 2, 'hex_invalido');
    return Uint8Array.from(valor.match(/../g), byte => parseInt(byte, 16));
  }

  function aleatorio(crypto, tamanho = 16) {
    return hex(crypto.getRandomValues(new Uint8Array(tamanho)));
  }

  async function hash(crypto, valor) {
    return hex(await crypto.subtle.digest('SHA-256', valor));
  }

  function criarSessoes({ agora = Date.now, crypto = globalThis.crypto } = {}) {
    const sessoes = new Map();
    const porConta = new Map();
    const atendimentos = new Map();

    function finalizar(s, estado) {
      s.estado = estado;
      s.conectado = false;
      s.codigoHash = null;
      if (porConta.get(s.conta) === s) porConta.delete(s.conta);
    }

    function atualizar(s) {
      if (TERMINAIS.has(s.estado)) return;
      const em = agora();
      if (em >= s.expiraEm || (s.estado === 'aguardando' && em >= s.codigoExpiraEm)) {
        finalizar(s, 'expirado');
      } else if (s.conectado && em - s.ultimoBatimento >= LIMITE_BATIMENTO_MS) {
        s.conectado = false;
        if (s.estado === 'gravando') s.estado = 'pausado';
      }
    }

    function obter({ conta, sessao, atendimento }) {
      const s = sessoes.get(sessao);
      exigir(s && s.conta === conta, 'sessao_invalida');
      exigir(s.atendimento === atendimento, 'atendimento_invalido');
      atualizar(s);
      return s;
    }

    function viva(contexto) {
      const s = obter(contexto);
      exigir(!TERMINAIS.has(s.estado), 'sessao_finalizada');
      return s;
    }

    function doGravador(contexto) {
      const s = viva(contexto);
      exigir(s.gravador && s.gravador === contexto.gravador, 'gravador_invalido');
      return s;
    }

    function visao(s) {
      return Object.freeze({
        sessao: s.sessao, conta: s.conta, atendimento: s.atendimento, estado: s.estado,
        gravador: s.gravador, conectado: s.conectado, consentimento: s.consentimento,
        codigoExpiraEm: s.codigoExpiraEm, expiraEm: s.expiraEm, ultimoBatimento: s.ultimoBatimento
      });
    }

    async function criar({ conta, atendimento }) {
      exigir(identificador(conta) && identificador(atendimento), 'contexto_invalido');
      if (!atendimentos.has(conta)) atendimentos.set(conta, atendimento);
      exigir(atendimentos.get(conta) === atendimento, 'atendimento_invalido');
      const codigo = aleatorio(crypto);
      const codigoHash = await hash(crypto, encoder.encode(codigo));
      exigir(atendimentos.get(conta) === atendimento, 'atendimento_invalido');
      const anterior = porConta.get(conta);
      if (anterior) atualizar(anterior);
      exigir(!porConta.has(conta), 'gravador_ativo');
      const em = agora();
      const s = {
        sessao: aleatorio(crypto), conta, atendimento, codigoHash, estado: 'aguardando',
        codigoExpiraEm: em + VALIDADE_CODIGO_MS, expiraEm: em + VALIDADE_SESSAO_MS,
        gravador: null, conectado: false, ultimoBatimento: null, consentimento: null,
        jaGravou: false, papeisReservados: new Set()
      };
      sessoes.set(s.sessao, s);
      porConta.set(conta, s);
      return { ...visao(s), codigo };
    }

    async function parear(contexto, codigo) {
      exigir(identificador(contexto.gravador), 'gravador_invalido');
      exigir(typeof codigo === 'string' && /^[0-9a-f]{32}$/.test(codigo), 'codigo_invalido');
      const codigoHash = await hash(crypto, encoder.encode(codigo));
      // A checagem e o consumo são síncronos após o digest, inclusive em corridas.
      const s = viva(contexto);
      exigir(s.estado === 'aguardando' && s.codigoHash === codigoHash, 'codigo_invalido');
      s.codigoHash = null;
      s.gravador = contexto.gravador;
      s.estado = 'pareado';
      s.conectado = true;
      s.ultimoBatimento = agora();
      return visao(s);
    }

    function registrarConsentimento(contexto, registro) {
      const s = viva(contexto);
      exigir(registro && registro.concedido === true && identificador(registro.id) &&
        inteiro(registro.em) && registro.em <= agora(), 'consentimento_invalido');
      exigir(!s.consentimento, 'consentimento_ja_registrado');
      s.consentimento = Object.freeze({ id: registro.id, em: registro.em, concedido: true });
      return visao(s);
    }

    function bater(contexto) {
      const s = doGravador(contexto);
      s.ultimoBatimento = agora();
      s.conectado = true;
      return visao(s);
    }

    function iniciar(contexto) {
      const s = doGravador(contexto);
      exigir(s.conectado && ['pareado', 'pausado'].includes(s.estado), 'estado_invalido');
      exigir(s.consentimento, 'consentimento_obrigatorio');
      s.estado = 'gravando';
      s.jaGravou = true;
      return visao(s);
    }

    function pausar(contexto) {
      const s = doGravador(contexto);
      exigir(s.estado === 'gravando', 'estado_invalido');
      s.estado = 'pausado';
      return visao(s);
    }

    function terminar(contexto, estado) {
      const s = viva(contexto);
      finalizar(s, estado);
      return visao(s);
    }

    function trocarAtendimento(conta, atendimentoAtual) {
      atendimentos.set(conta, atendimentoAtual);
      const s = porConta.get(conta);
      if (!s) return null;
      atualizar(s);
      if (!TERMINAIS.has(s.estado) && s.atendimento !== atendimentoAtual) finalizar(s, 'encerrado');
      return visao(s);
    }

    function validarFrase(contexto, nova = false) {
      const s = doGravador(contexto);
      exigir(s.conectado && s.consentimento && s.jaGravou, 'gravacao_indisponivel');
      exigir(nova ? s.estado === 'gravando' : ['gravando', 'pausado'].includes(s.estado), 'estado_invalido');
    }

    function reservarPapel(contexto, papel) {
      const s = doGravador(contexto);
      exigir(['emissor', 'receptor'].includes(papel) && !s.papeisReservados.has(papel), 'papel_ja_reservado');
      s.papeisReservados.add(papel);
    }

    return Object.freeze({
      criar, parear, registrarConsentimento, bater, iniciar, pausar, trocarAtendimento,
      consultar: contexto => visao(obter(contexto)),
      encerrar: contexto => terminar(contexto, 'encerrado'),
      revogar: contexto => terminar(contexto, 'revogado'), validarFrase, reservarPapel
    });
  }

  function validarEnvelope(frase) {
    const campos = ['versao', 'sessao', 'seq', 'id', 'texto', 'em'];
    exigir(frase && Object.keys(frase).length === campos.length &&
      campos.every(campo => Object.prototype.hasOwnProperty.call(frase, campo)) &&
      frase.versao === VERSAO && identificador(frase.sessao) && inteiro(frase.seq) && frase.seq > 0 &&
      identificador(frase.id) && identificador(frase.texto) && inteiro(frase.em), 'envelope_invalido');
    return Object.freeze({ versao: VERSAO, sessao: frase.sessao, seq: frase.seq,
      id: frase.id, texto: frase.texto, em: frase.em });
  }

  function criarEmissor({ sessoes, contexto, crypto = globalThis.crypto, agora = Date.now }) {
    const vinculo = Object.freeze({ ...contexto });
    sessoes.reservarPapel(vinculo, 'emissor');
    const frases = new Map();
    let ultima = 0;

    function frase(texto, em = agora()) {
      sessoes.validarFrase(vinculo, true);
      const envelope = validarEnvelope({ versao: VERSAO, sessao: vinculo.sessao,
        seq: ultima + 1, id: aleatorio(crypto), texto, em });
      ultima = envelope.seq;
      frases.set(ultima, envelope);
      return envelope;
    }

    function reenviar(faltam) {
      sessoes.validarFrase(vinculo);
      exigir(Array.isArray(faltam) && faltam.every(f => f && inteiro(f.de) && inteiro(f.ate) &&
        f.de > 0 && f.de <= f.ate && f.ate <= ultima), 'reenvio_indisponivel');
      return Array.from(frases.values()).filter(frase =>
        faltam.some(f => frase.seq >= f.de && frase.seq <= f.ate));
    }

    return Object.freeze({ frase, reenviar, ultima: () => ultima });
  }

  function criarReceptor({ sessoes, contexto }) {
    const vinculo = Object.freeze({ ...contexto });
    const frases = new Map();
    sessoes.reservarPapel(vinculo, 'receptor');
    const ids = new Map();
    let confirmada = 0;
    let ultima = 0;

    function autorizar(atual) {
      exigir(atual && atual.conta === vinculo.conta && atual.sessao === vinculo.sessao &&
        atual.atendimento === vinculo.atendimento && atual.gravador === vinculo.gravador, 'contexto_invalido');
      sessoes.validarFrase(vinculo);
    }

    function estado(novas = []) {
      const faltam = [];
      let inicio = confirmada + 1;
      const recebidas = Array.from(frases.keys()).filter(seq => seq > confirmada).sort((a, b) => a - b);
      for (const seq of recebidas) {
        if (seq > inicio) faltam.push({ de: inicio, ate: seq - 1 });
        inicio = seq + 1;
      }
      if (inicio <= ultima) faltam.push({ de: inicio, ate: ultima });
      return { confirmada, faltam, novas };
    }

    function receber(envelope, atual) {
      autorizar(atual);
      const frase = validarEnvelope(envelope);
      exigir(frase.sessao === vinculo.sessao, 'sessao_invalida');
      const anterior = frases.get(frase.seq);
      if (anterior) {
        exigir(JSON.stringify(anterior) === JSON.stringify(frase), 'frase_conflitante');
        return estado();
      }
      exigir(!ids.has(frase.id), 'frase_conflitante');
      frases.set(frase.seq, frase);
      ids.set(frase.id, frase.seq);
      ultima = Math.max(ultima, frase.seq);
      const novas = [];
      while (frases.has(confirmada + 1)) novas.push(frases.get(++confirmada));
      return estado(novas);
    }

    // O último seq anunciado pelo emissor permite detectar inclusive a perda da cauda.
    function anunciarUltima(seq, atual) {
      autorizar(atual);
      exigir(inteiro(seq), 'sequencia_invalida');
      ultima = Math.max(ultima, seq);
      return estado();
    }

    // Permite retomar o consumo local se a entrega ao Radar falhar depois do recebimento.
    function confirmadasDesde(ate, atual) {
      autorizar(atual);
      exigir(inteiro(ate) && ate <= confirmada, 'sequencia_invalida');
      const resultado = [];
      for (let seq = ate + 1; seq <= confirmada; seq++) resultado.push(frases.get(seq));
      return resultado;
    }

    return Object.freeze({ receber, anunciarUltima, confirmadasDesde, estado: () => estado() });
  }

  function aad(sessao, seq) {
    return encoder.encode(JSON.stringify([VERSAO, sessao, seq]));
  }

  async function criarChaves({ crypto = globalThis.crypto } = {}) {
    const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    const publica = hex(await crypto.subtle.exportKey('raw', par.publicKey));
    const impressao = await hash(crypto, deHex(publica));
    let usada = false;

    // A impressão esperada deve vir da verificação independente do outro dispositivo.
    async function estabelecer({ sessao, papel, publicaRemota, impressaoEsperada }) {
      exigir(!usada, 'chave_ja_usada');
      exigir(identificador(sessao) && ['celular', 'computador'].includes(papel), 'contexto_invalido');
      const bytes = deHex(publicaRemota, 65);
      exigir(publicaRemota !== publica && await hash(crypto, bytes) === impressaoEsperada, 'chave_nao_verificada');
      exigir(!usada, 'chave_ja_usada');
      usada = true;
      const remota = await crypto.subtle.importKey('raw', bytes, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const segredo = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: remota }, par.privateKey, 256));
      let material;
      try {
        material = await crypto.subtle.importKey('raw', segredo, 'HKDF', false, ['deriveKey']);
      } finally {
        segredo.fill(0);
      }
      const chave = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256',
        salt: encoder.encode(sessao), info: encoder.encode('nexa-gravador/1/frases') }, material,
        { name: 'AES-GCM', length: 256 }, false, [papel === 'celular' ? 'encrypt' : 'decrypt']);
      const prefixo = crypto.getRandomValues(new Uint8Array(8));
      prefixo[0] = (prefixo[0] & 0x7f) | (publica < publicaRemota ? 0 : 0x80);
      let contador = 0;

      async function cifrar(envelope) {
        exigir(papel === 'celular', 'papel_invalido');
        const frase = validarEnvelope(envelope);
        exigir(frase.sessao === sessao, 'sessao_invalida');
        exigir(contador < 0xffffffff, 'chave_esgotada');
        // Um único cifrador para cada par de chaves efêmeras. Reserva antes do await.
        const iv = new Uint8Array(12);
        iv.set(prefixo);
        new DataView(iv.buffer).setUint32(8, ++contador);
        const cifra = await crypto.subtle.encrypt({ name: 'AES-GCM', iv,
          additionalData: aad(sessao, frase.seq), tagLength: 128 }, chave, encoder.encode(JSON.stringify(frase)));
        return Object.freeze({ versao: VERSAO, sessao, seq: frase.seq, iv: hex(iv), cifra: hex(cifra) });
      }

      async function decifrar(pacote) {
        exigir(papel === 'computador', 'papel_invalido');
        exigir(pacote && pacote.versao === VERSAO && pacote.sessao === sessao &&
          inteiro(pacote.seq) && pacote.seq > 0, 'pacote_invalido');
        const { seq, iv, cifra } = pacote;
        const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deHex(iv, 12),
          additionalData: aad(sessao, seq), tagLength: 128 }, chave, deHex(cifra));
        const frase = validarEnvelope(JSON.parse(decoder.decode(claro)));
        exigir(frase.sessao === sessao && frase.seq === seq, 'pacote_invalido');
        return frase;
      }

      return Object.freeze({ cifrar, decifrar });
    }

    return Object.freeze({ publica, impressao, estabelecer });
  }

  return Object.freeze({ VERSAO, VALIDADE_CODIGO_MS, VALIDADE_SESSAO_MS, LIMITE_BATIMENTO_MS,
    criarSessoes, criarEmissor, criarReceptor, criarChaves });
});
