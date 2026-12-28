/* Gravador remoto desligado. Montagem explícita; transporte e captura injetados.
 * Contrato de portas e integração: docs/gravador/LEIAME.md. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./nexa-gravador-core.js'));
  } else if (root.NEXA_GRAVADOR === true) {
    root.NexaGravadorUI = factory(root.NexaGravadorCore);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  'use strict';

  const terminais = new Set(['encerrado', 'expirado', 'revogado']);
  const rotulos = {
    inicial: 'Desconectado', aguardando: 'Aguardando', conectado: 'Conectado',
    gravando: 'Gravando', pausado: 'Pausado', caiu: 'Caiu — conexão perdida',
    encerrado: 'Encerrado', expirado: 'Expirado', revogado: 'Revogado'
  };

  function criarAdaptador({ papel, transporte, conta, atendimento, gravador, nome,
    captura, aoFrase, agora = Date.now, crypto = globalThis.crypto }) {
    const celular = papel === 'celular';
    if (!celular && papel !== 'computador') throw new Error('papel_invalido');
    if ((celular && !captura) || (!celular && typeof aoFrase !== 'function')) throw new Error('integracao_ausente');
    const sessoes = transporte.sessoes;
    const ouvintes = new Set();
    let contexto, cancelarEscuta, emissor, receptor;
    let estado = 'inicial', codigo = '', aparelho = '', consentido = false, aviso = '';
    let ocupado = false, encerrando = false, falhaDrenagem = false;
    let finalConfirmado = false, interrupcaoCaptura = false;
    let geracao = 0, capturaAtiva = false, tokenCaptura = 0;
    let entregue = 0, pedido = '', ultimoBatimento = -Infinity;
    let tempo = 0, desde = null;

    function visao() {
      return Object.freeze({ estado, codigo, aparelho, consentido, aviso, ocupado, encerrando, falhaDrenagem,
        filaConfirmada: estado === 'encerrado' && finalConfirmado, interrupcaoCaptura,
        tempoMs: tempo + (desde === null ? 0 : Math.max(0, agora() - desde)) });
    }

    function publicar() {
      const atual = visao();
      for (const ouvir of ouvintes) ouvir(atual);
    }

    function pararRelogio() {
      if (desde !== null) tempo += Math.max(0, agora() - desde);
      desde = null;
    }

    function interromper() {
      pararRelogio();
      if (!capturaAtiva) return;
      capturaAtiva = false;
      tokenCaptura++;
      try {
        captura.interromper();
      } catch {
        falhaDrenagem = true;
        aviso = 'Falha ao interromper a captura. Encerre a captura no aparelho.';
      }
    }

    function liberar() {
      interromper();
      try { cancelarEscuta?.(); } catch { /* porta já indisponível */ }
      cancelarEscuta = contexto = emissor = receptor = undefined;
      codigo = '';
      ocupado = encerrando = false;
    }

    function atualizar() {
      if (!contexto) return null;
      const s = sessoes.consultar(contexto);
      if (terminais.has(s.estado)) {
        if (s.estado !== 'encerrado' || !finalConfirmado) {
          aviso = 'Sessão interrompida. Pode haver frases sem confirmação.';
        } else {
          aviso = interrupcaoCaptura ? 'A fila foi confirmada. Resultados em processamento na queda podem ter sido perdidos.' : '';
        }
        estado = s.estado;
        liberar();
        publicar();
        return null;
      }
      if (s.gravador && !contexto.gravador) contexto = { ...contexto, gravador: s.gravador };
      if (!celular && s.gravador && !receptor) receptor = core.criarReceptor({ sessoes, contexto });
      aparelho = s.nome || aparelho;
      consentido = Boolean(s.consentimento);
      if (s.estado !== 'aguardando') codigo = '';
      const novo = s.estado === 'aguardando' ? 'aguardando' :
        !s.conectado ? 'caiu' : s.estado === 'pareado' ? 'conectado' : s.estado;
      if (novo === 'caiu') {
        if (capturaAtiva) {
          interrupcaoCaptura = true;
          interromper();
        }
        if (estado !== 'caiu' && !falhaDrenagem) aviso = 'Conexão perdida. A gravação foi interrompida. Mantenha esta tela aberta.';
      } else if (estado === 'caiu' && !falhaDrenagem) {
        aviso = interrupcaoCaptura ?
          'Conexão restabelecida. Resultados em processamento na queda podem ter sido perdidos. Retome quando desejar.' :
          'Conexão restabelecida. Retome a gravação quando desejar.';
      }
      if (celular && novo !== 'gravando' && capturaAtiva) interromper();
      estado = novo;
      publicar();
      return s;
    }

    function enviar(tipo, dados = {}) {
      if (!contexto) return;
      try {
        transporte.enviar(contexto, { tipo, ...dados });
      } catch {
        // O emissor conserva a frase; o anúncio periódico recupera inclusive a cauda.
        aviso = 'Comunicação indisponível. Aguardando nova tentativa.';
        publicar();
      }
    }

    function anunciar() {
      if (!emissor || !contexto) return;
      if (estado === 'gravando' || estado === 'pausado' || (encerrando && estado === 'conectado')) {
        enviar('ultima', { seq: emissor.ultima(), final: encerrando && !ocupado && !falhaDrenagem,
          interrompida: interrupcaoCaptura });
      }
    }

    function consumir() {
      // O consumidor é síncrono e deve ser atômico ou idempotente por id.
      if (!receptor || receptor.estado().confirmada === entregue) return;
      try {
        const vinculo = contexto;
        for (const frase of receptor.confirmadasDesde(entregue, vinculo)) {
          if (contexto !== vinculo) return;
          aoFrase(frase);
          if (contexto !== vinculo) return;
          entregue = frase.seq;
        }
      } catch {
        aviso = 'Entrega pendente no computador. Tentaremos novamente.';
        publicar();
      }
    }

    function pedirLacunas(resultado, repetir = false) {
      const chave = JSON.stringify(resultado.faltam);
      if (resultado.faltam.length && (repetir || chave !== pedido)) {
        enviar('reenviar', { faltam: resultado.faltam });
      }
      pedido = chave;
    }

    function receberComputador(mensagem) {
      if (!receptor) return;
      if (mensagem.tipo === 'frase') {
        pedirLacunas(receptor.receber(mensagem.frase, contexto));
        consumir();
      } else if (mensagem.tipo === 'ultima') {
        if (!Number.isSafeInteger(mensagem.seq) || mensagem.seq < 0) return;
        if (mensagem.interrompida === true) interrupcaoCaptura = true;
        // Uma sessão nunca iniciada pode terminar com zero frases.
        const resultado = mensagem.seq === 0 ? receptor.estado() :
          receptor.anunciarUltima(mensagem.seq, contexto);
        pedirLacunas(resultado, true);
        consumir();
        if (mensagem.final === true && ['conectado', 'pausado'].includes(estado) &&
            !resultado.faltam.length && entregue === mensagem.seq && resultado.confirmada === entregue && contexto) {
          finalConfirmado = true;
          enviar('final-confirmado', { seq: entregue });
        }
      }
    }

    function receberCelular(mensagem) {
      if (mensagem.tipo === 'reenviar') {
        for (const frase of emissor.reenviar(mensagem.faltam)) enviar('frase', { frase });
      } else if (mensagem.tipo === 'encerrar') {
        void encerrar();
      } else if (mensagem.tipo === 'final-confirmado' && encerrando && !ocupado &&
          !falhaDrenagem && ['conectado', 'pausado'].includes(estado) && mensagem.seq === emissor.ultima()) {
        finalConfirmado = true;
        sessoes.encerrar(contexto);
        atualizar();
      }
    }

    function receber(mensagem, sessao) {
      if (contexto?.sessao !== sessao || !mensagem) return;
      try {
        const s = atualizar();
        if (!s?.conectado) return;
        if (celular) receberCelular(mensagem);
        else receberComputador(mensagem);
      } catch {
        aviso = 'Mensagem do gravador indisponível. Aguardando nova tentativa.';
        publicar();
      }
    }

    function preparar(novoContexto) {
      contexto = novoContexto;
      entregue = tempo = 0;
      desde = null;
      pedido = aparelho = aviso = '';
      consentido = falhaDrenagem = encerrando = finalConfirmado = interrupcaoCaptura = false;
      ultimoBatimento = -Infinity;
      const sessao = contexto.sessao;
      cancelarEscuta = transporte.assinar(contexto, m => receber(m, sessao));
      if (celular) emissor = core.criarEmissor({ sessoes, contexto, agora, crypto });
      atualizar();
    }

    function cancelarPreparacao() {
      if (!contexto) return;
      try { sessoes.encerrar(contexto); } catch { /* já encerrada */ }
      liberar();
      estado = 'encerrado';
    }

    async function abrir() {
      if (celular || contexto || ocupado) return;
      ocupado = true;
      aviso = '';
      publicar();
      const tentativa = ++geracao;
      try {
        const convite = await transporte.criar({ conta, atendimento });
        if (tentativa !== geracao) {
          try { sessoes.encerrar(convite.contexto); } catch { /* já encerrada */ }
          return;
        }
        codigo = convite.codigo;
        preparar(convite.contexto);
      } catch {
        if (tentativa === geracao) {
          cancelarPreparacao();
          aviso = 'Não foi possível criar o código. Tente novamente.';
        }
      } finally {
        if (tentativa === geracao) {
          ocupado = false;
          publicar();
        }
      }
    }

    async function parear(codigoDigitado) {
      if (!celular || contexto || ocupado) return;
      ocupado = true;
      aviso = '';
      publicar();
      const tentativa = ++geracao;
      try {
        const vinculo = await transporte.parear({ codigo: codigoDigitado.trim(), gravador, nome });
        if (tentativa !== geracao) {
          try { sessoes.encerrar(vinculo); } catch { /* já encerrada */ }
          return;
        }
        preparar(vinculo);
      } catch {
        if (tentativa === geracao) {
          cancelarPreparacao();
          aviso = 'Código inválido ou indisponível. Confira no computador.';
        }
      } finally {
        if (tentativa === geracao) {
          ocupado = false;
          publicar();
        }
      }
    }

    function fraseConcluida(texto, em = agora(), token = tokenCaptura) {
      if (!celular || !capturaAtiva || token !== tokenCaptura || !atualizar()?.conectado ||
          estado !== 'gravando' || !capturaAtiva) return false;
      if (typeof texto !== 'string' || !texto.trim()) return false;
      const frase = emissor.frase(texto, em);
      enviar('frase', { frase });
      return true;
    }

    async function iniciar(confirmacao) {
      if (!celular || ocupado || encerrando || falhaDrenagem || !atualizar()?.conectado ||
          !['conectado', 'pausado'].includes(estado)) return;
      if (!consentido && confirmacao !== true) {
        aviso = 'Confirme o consentimento do paciente antes de iniciar.';
        publicar();
        return;
      }
      ocupado = true;
      aviso = '';
      const sessao = contexto.sessao;
      const token = ++tokenCaptura;
      try {
        if (!consentido) {
          sessoes.registrarConsentimento(contexto, {
            id: crypto.randomUUID(), em: agora(), concedido: true
          });
        }
        sessoes.iniciar(contexto);
        capturaAtiva = true;
        desde = agora();
        atualizar();
        await captura.iniciar((texto, em) => fraseConcluida(texto, em, token));
      } catch {
        if (contexto?.sessao === sessao) {
          interromper();
          if (sessoes.consultar(contexto).estado === 'gravando') sessoes.pausar(contexto);
          aviso = 'Não foi possível iniciar a gravação.';
        }
      } finally {
        if (contexto?.sessao === sessao) {
          ocupado = false;
          atualizar();
        }
      }
    }

    async function pausar() {
      if (!celular || ocupado || !atualizar() || estado !== 'gravando') return false;
      ocupado = true;
      pararRelogio();
      publicar();
      const sessao = contexto.sessao;
      const token = tokenCaptura;
      try {
        // A captura para de aceitar áudio e entrega resultados finais pendentes antes de resolver.
        await captura.pausar();
        if (contexto?.sessao !== sessao || token !== tokenCaptura || !atualizar()?.conectado) return false;
        capturaAtiva = false;
        tokenCaptura++;
        sessoes.pausar(contexto);
        return true;
      } catch {
        if (contexto?.sessao === sessao) {
          interromper();
          if (sessoes.consultar(contexto).estado === 'gravando') sessoes.pausar(contexto);
          falhaDrenagem = true;
          aviso = 'Falha ao finalizar a captura. Pode haver frases pendentes.';
        }
        return false;
      } finally {
        if (contexto?.sessao === sessao) {
          ocupado = false;
          atualizar();
          anunciar();
        }
      }
    }

    async function encerrar() {
      if (!atualizar()) return;
      encerrando = true;
      publicar();
      if (!celular) {
        if (estado === 'aguardando') {
          finalConfirmado = true;
          sessoes.encerrar(contexto);
          atualizar();
        } else enviar('encerrar');
        return;
      }
      if (ocupado || estado === 'caiu') return;
      if (estado === 'gravando') await pausar();
      anunciar();
    }

    function tick() {
      if (!atualizar()) return;
      if (celular) {
        if (agora() - ultimoBatimento >= 5000) {
          ultimoBatimento = agora();
          try { transporte.bater(contexto); } catch { /* mantém o último batimento */ }
          if (!atualizar()) return;
        }
        if (encerrando && estado === 'gravando' && !ocupado) void encerrar();
        else anunciar();
      } else {
        if (estado !== 'caiu') consumir();
        if (encerrando) enviar('encerrar');
      }
    }

    function trocarAtendimento(novo) {
      if (celular) return;
      if (novo === atendimento) return;
      geracao++;
      sessoes.trocarAtendimento(conta, novo);
      atendimento = novo;
      if (contexto) {
        finalConfirmado = false;
        estado = 'encerrado';
        aviso = 'Atendimento alterado. Frases pendentes da sessão anterior podem não ter sido confirmadas.';
      }
      liberar();
      publicar();
    }

    function destruir() {
      // Desmontagem não equivale a finalização normal. O chamador deve aguardar encerrar.
      geracao++;
      if (contexto) {
        try { sessoes.encerrar(contexto); } catch { /* sessão terminal */ }
      }
      liberar();
      ouvintes.clear();
    }

    return Object.freeze({ visao, observar(ouvir) {
      ouvintes.add(ouvir);
      ouvir(visao());
      return () => ouvintes.delete(ouvir);
    }, abrir, parear, iniciar, pausar, encerrar, tick, trocarAtendimento, destruir });
  }

  function montar(elemento, opcoes) {
    if (typeof window === 'undefined' || window.NEXA_GRAVADOR !== true) return null;
    const celular = opcoes.papel === 'celular';
    const adaptador = criarAdaptador(opcoes);
    elemento.innerHTML = celular ? `
      <section class="ng-card ng-celular" aria-label="Gravador do celular">
        <header><h1>Gravador do celular</h1><p>Use o celular como microfone do atendimento.</p></header>
        <p class="ng-status" data-ng="estado" role="status" aria-live="polite"></p>
        <form data-ng="parear">
          <label>Código do computador<input data-ng="entrada" type="text" autocomplete="off" autocapitalize="off" required maxlength="32"></label>
          <button class="ng-primary" type="submit">Conectar</button>
        </form>
        <div data-ng="controles" hidden>
          <p class="ng-timer" data-ng="tempo" role="timer" aria-label="Tempo de gravação">00:00</p>
          <label class="ng-consent" data-ng="consentimento"><input type="checkbox" data-ng="check"> Confirmo que o paciente consentiu com a gravação.</label>
          <button class="ng-primary ng-record" data-ng="iniciar" type="button">Iniciar</button>
          <button class="ng-primary ng-record" data-ng="pausar" type="button" hidden>Pausar</button>
          <button data-ng="encerrar" type="button">Encerrar</button>
          <p class="ng-hint">Mantenha a tela ligada e esta página aberta.</p>
        </div>
        <p class="ng-aviso" data-ng="aviso" aria-live="polite"></p>
      </section>` : `
      <section class="ng-card" aria-label="Gravador remoto">
        <button class="ng-primary" data-ng="abrir" type="button">Usar o celular como gravador</button>
        <div data-ng="painel" hidden>
          <header><h2>Gravador remoto</h2><p data-ng="aparelho"></p></header>
          <div class="ng-pareamento" data-ng="convite" hidden>
            <div><p>Digite este código no celular.</p><output data-ng="codigo" class="ng-codigo" aria-label="Código de pareamento"></output><p class="ng-hint">Válido por 5 minutos.</p></div>
            <div class="ng-qr" aria-label="QR indisponível">QR em preparação</div>
          </div>
          <p class="ng-status" data-ng="estado" role="status" aria-live="polite"></p>
          <button data-ng="encerrar" type="button">Desconectar</button>
        </div>
        <p class="ng-aviso" data-ng="aviso" aria-live="polite"></p>
      </section>`;
    elemento.classList.add('nexa-gravador-ui');
    const el = chave => elemento.querySelector('[data-ng="' + chave + '"]');
    const texto = (chave, valor) => { if (el(chave).textContent !== valor) el(chave).textContent = valor; };
    const ocultar = (chave, valor) => { el(chave).hidden = valor; };
    const desabilitar = (chave, valor) => { el(chave).disabled = valor; };
    const cancelar = adaptador.observar(s => {
      const livre = s.estado === 'inicial' || terminais.has(s.estado);
      texto('estado', rotulos[s.estado]);
      texto('aviso', [s.aviso, s.encerrando && !s.falhaDrenagem ? 'Aguardando confirmação das frases pendentes…' : ''].filter(Boolean).join(' '));
      el('estado').dataset.estado = s.estado;
      if (celular) {
        ocultar('parear', !livre);
        ocultar('controles', livre);
        el('parear').querySelector('button').disabled = s.ocupado;
        desabilitar('entrada', s.ocupado);
        const segundos = Math.floor(s.tempoMs / 1000);
        texto('tempo', String(Math.floor(segundos / 60)).padStart(2, '0') + ':' + String(segundos % 60).padStart(2, '0'));
        ocultar('consentimento', s.consentido);
        if (livre) el('check').checked = false;
        ocultar('iniciar', s.estado === 'gravando');
        ocultar('pausar', s.estado !== 'gravando');
        desabilitar('iniciar', s.ocupado || s.encerrando || s.falhaDrenagem || !['conectado', 'pausado'].includes(s.estado) ||
          (!s.consentido && !el('check').checked));
        desabilitar('pausar', s.ocupado || s.encerrando);
        desabilitar('encerrar', s.ocupado || s.encerrando);
      } else {
        ocultar('abrir', !livre);
        desabilitar('abrir', s.ocupado);
        ocultar('painel', s.estado === 'inicial');
        ocultar('convite', s.estado !== 'aguardando');
        texto('codigo', s.codigo);
        texto('aparelho', s.aparelho ? 'Aparelho: ' + s.aparelho : 'Nenhum aparelho conectado');
        ocultar('encerrar', livre);
        desabilitar('encerrar', s.encerrando);
      }
    });
    if (celular) {
      el('parear').addEventListener('submit', async evento => {
        evento.preventDefault();
        await adaptador.parear(el('entrada').value);
        el('entrada').value = '';
      });
      el('check').addEventListener('change', () => {
        const s = adaptador.visao();
        desabilitar('iniciar', s.ocupado || s.encerrando || s.falhaDrenagem || !['conectado', 'pausado'].includes(s.estado) ||
          (!s.consentido && !el('check').checked));
      });
      el('iniciar').addEventListener('click', () => void adaptador.iniciar(el('check').checked));
      el('pausar').addEventListener('click', () => void adaptador.pausar());
    } else {
      el('abrir').addEventListener('click', () => void adaptador.abrir());
    }
    el('encerrar').addEventListener('click', () => void adaptador.encerrar());
    const timer = setInterval(() => adaptador.tick(), 1000);
    return Object.freeze({ adaptador, destruir() {
      clearInterval(timer);
      cancelar();
      adaptador.destruir();
      elemento.replaceChildren();
      elemento.classList.remove('nexa-gravador-ui');
    } });
  }

  return Object.freeze({ criarAdaptador, montar });
});
