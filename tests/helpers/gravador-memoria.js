/* EXCLUSIVO DOS TESTES. Autoridade compartilhada e canal descartável em RAM. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../nexa-gravador-core.js'));
  else root.criarGravadorMemoria = factory(root.NexaGravadorCore);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (core) {
  return function criarGravadorMemoria({ agora = Date.now, crypto = globalThis.crypto, automatico = false } = {}) {
    const autoridade = core.criarSessoes({ agora, crypto });
    const convites = new Map();
    const nomes = new Map();
    const assinantes = new Map();
    const fila = [];
    let contador = 0;
    let ligado = true;

    const sessoes = {
      ...autoridade,
      consultar(contexto) {
        return { ...autoridade.consultar(contexto), nome: nomes.get(contexto.sessao) || '' };
      }
    };

    function entregar(item) {
      if (!ligado || !item) return;
      assinantes.get(item.destino + item.sessao)?.(item.mensagem);
    }

    function porta(papel) {
      const destino = papel === 'computador' ? 'celular' : 'computador';
      return {
        sessoes,
        async criar(dados) {
          const convite = await autoridade.criar(dados);
          const contexto = { ...dados, sessao: convite.sessao };
          const codigo = String(++contador).padStart(6, '0');
          convites.set(codigo, { contexto, segredo: convite.codigo });
          return { contexto, codigo };
        },
        async parear({ codigo, gravador, nome }) {
          const convite = convites.get(codigo);
          if (!convite) throw new Error('codigo_invalido');
          const contexto = { ...convite.contexto, gravador };
          await autoridade.parear(contexto, convite.segredo);
          convites.delete(codigo);
          nomes.set(contexto.sessao, nome);
          return contexto;
        },
        assinar(contexto, ouvir) {
          const chave = papel + contexto.sessao;
          assinantes.set(chave, ouvir);
          return () => assinantes.delete(chave);
        },
        enviar(contexto, mensagem) {
          if (!ligado) return;
          const item = { destino, sessao: contexto.sessao, mensagem };
          if (automatico) queueMicrotask(() => entregar(item));
          else fila.push(item);
        },
        bater(contexto) {
          if (ligado && assinantes.has(destino + contexto.sessao)) autoridade.bater(contexto);
        }
      };
    }

    return { computador: porta('computador'), celular: porta('celular'), fila, entregar,
      esvaziar() {
        let limite = 500;
        while (fila.length && --limite) entregar(fila.shift());
        if (fila.length) throw new Error('fila_de_teste_nao_convergiu');
      },
      conectar(valor) { ligado = valor; }
    };
  };
});
