import { readFile } from 'node:fs/promises';
import { EntradaInvalida } from './casos.mjs';

// A configuração pública vem exclusivamente do aplicativo NEXA.
async function configuracao() {
  const html = await readFile(new URL('../../index.html', import.meta.url), 'utf8');
  const url = new URL(html.match(/const SUPABASE_URL\s*=\s*['"]([^'"]+)['"]/)?.[1]);
  const chave = html.match(/const SUPABASE_ANON_KEY\s*=\s*['"]([^'"]+)['"]/)?.[1];
  if (url.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname)
      || url.href !== url.origin + '/' || !chave) throw new Error();
  return { origem: url.origin, chave };
}

export function fonteDaConta({ fetch: buscar = globalThis.fetch } = {}) {
  let sessao;
  let config;
  let geracao = 0;
  const sair = () => { sessao = undefined; geracao++; };

  async function chamar(caminho, opcoes) {
    const { origem, chave } = config ??= await configuracao();
    const url = new URL(caminho, origem);
    if (url.origin !== origem) throw new Error();
    const resposta = await buscar(url.href, {
      ...opcoes, redirect: 'error', headers: { apikey: chave, ...opcoes.headers },
    });
    if (!resposta.ok) throw new Error();
    return resposta.json();
  }

  async function entrar({ email, senha }, signal) {
    sair();
    const versao = geracao;
    try {
      if (typeof email !== 'string' || !email.trim() || typeof senha !== 'string' || !senha) throw new Error();
      const dados = await chamar('/auth/v1/token?grant_type=password', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password: senha }),
      });
      if (signal?.aborted || versao !== geracao || typeof dados.access_token !== 'string' || !dados.access_token
          || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(dados.user?.id)) throw new Error();
      sessao = { token: dados.access_token, id: dados.user.id };
    } catch {
      throw new EntradaInvalida('Não foi possível entrar na conta NEXA. Confira o e-mail e a senha.');
    }
  }

  async function ler(signal) {
    const ativa = sessao;
    const registros = [];
    try {
      if (!ativa) throw new Error();
      for (let offset = 0; offset < 600; offset += 200) {
        if (signal?.aborted || sessao !== ativa) throw new Error();
        const parametros = new URLSearchParams({
          select: 'id,fields,originalNexaFields:processing_meta->originalNexaFields,sem_ia:processing_meta->sem_ia',
          user_id: 'eq.' + ativa.id, order: 'created_at.desc,id.desc', limit: '200', offset: String(offset),
        });
        const pagina = await chamar('/rest/v1/consultation_history?' + parametros, {
          method: 'GET', signal, headers: { Authorization: 'Bearer ' + ativa.token },
        });
        if (signal?.aborted || sessao !== ativa || !Array.isArray(pagina) || pagina.length > 200) throw new Error();
        registros.push(...pagina.map(r => ({ id: r.id, fields: r.fields, sem_ia: r.sem_ia,
          processing_meta: { originalNexaFields: r.originalNexaFields } })));
        if (pagina.length < 200) break;
      }
      return registros;
    } catch {
      if (sessao === ativa) sair();
      throw new EntradaInvalida('Não foi possível ler o histórico. Entre novamente na conta NEXA.');
    }
  }

  // Consultas recentes para a revisão do médico, com a transcrição quando ela foi guardada.
  async function lerParaRevisar(signal, limite = 100) {
    const ativa = sessao;
    const pedir = (tabela, parametros) => chamar('/rest/v1/' + tabela + '?' + new URLSearchParams(parametros), {
      method: 'GET', signal, headers: { Authorization: 'Bearer ' + ativa.token },
    });
    try {
      if (!ativa) throw new Error();
      const consultas = await pedir('consultation_history', {
        select: 'id,created_at,fields,original:processing_meta->originalNexaFields',
        user_id: 'eq.' + ativa.id, 'processing_meta->originalNexaFields': 'not.is.null',
        order: 'created_at.desc,id.desc', limit: String(limite),
      });
      if (!Array.isArray(consultas) || consultas.length > limite) throw new Error();
      const ids = consultas.map(c => c.id).filter(id => /^[\w-]{1,80}$/.test(id));
      const textos = new Map();
      // Em grupos pequenos: a transcrição é longa e o endereço tem tamanho máximo.
      for (let i = 0; i < ids.length; i += 25) {
        const linhas = await pedir('nexa_transcricoes', {
          select: 'consulta,texto', owner: 'eq.' + ativa.id, consulta: 'in.(' + ids.slice(i, i + 25).join(',') + ')', order: 'criada_em.asc',
        });
        if (!Array.isArray(linhas)) throw new Error();
        for (const linha of linhas) textos.set(linha.consulta, linha.texto);
      }
      if (signal?.aborted || sessao !== ativa) throw new Error();
      return consultas.map(c => ({ id: c.id, quando: c.created_at, fields: c.fields, original: c.original, transcricao: textos.get(c.id) || '' }));
    } catch {
      if (sessao === ativa) sair();
      throw new EntradaInvalida('Não foi possível ler as consultas. Confira a internet e entre de novo.');
    }
  }
  return { entrar, ler, lerParaRevisar, sair, conectada: () => !!sessao };
}
