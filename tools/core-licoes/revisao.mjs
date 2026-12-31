import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import fecharDia from '../../nexa-fechar-dia.js';
import { EntradaInvalida } from './casos.mjs';
import { TIPOS_ERRO, tipoErro, vazio } from './historico.mjs';

const { norm } = fecharDia;
export const ESQUEMA_REVISAO = 'nexa-core-revisao/1';
export const CAMPOS_REVISAO = {
  queixa_principal: 'Queixa principal', hda: 'História (HDA)', medicacoes: 'Medicações', alergias: 'Alergias',
  comorbidades: 'Doenças crônicas', antecedentes: 'Antecedentes', hipotese_diagnostica: 'Avaliação',
};
const nomes = Object.keys(CAMPOS_REVISAO);
const texto = valor => typeof valor === 'string' ? valor : '';
const resumo256 = valor => createHash('sha256').update(valor, 'utf8').digest('hex');
// O identificador da consulta não vai para o arquivo: só a impressão dele, para reconhecer a mesma consulta depois.
export const chaveConsulta = id => resumo256(ESQUEMA_REVISAO + ':' + id);

export function prepararRevisao(consultas) {
  return consultas.filter(c => c?.id && c.fields && c.original && nomes.some(n => !vazio(texto(c.original[n])))).map(c => ({
    chave: chaveConsulta(c.id), quando: c.quando, transcricao: texto(c.transcricao),
    campos: Object.fromEntries(nomes.map(n => [n, { nexa: texto(c.original[n]), atual: texto(c.fields[n]) }])),
  }));
}

/* Compara o que o NEXA escreveu com a versão final do médico, inclusive o que ele já tinha corrigido no atendimento.
 * A avaliação fica fora da conta: a IA não escreve hipótese, então diferença ali não é erro. */
function erros(item, final) {
  return nomes.filter(n => n !== 'hipotese_diagnostica').flatMap(campo => {
    const antes = item.campos[campo].nexa, depois = final[campo];
    return norm(antes) === norm(depois) || (vazio(antes) && vazio(depois)) ? [] : [{ campo, tipo: tipoErro(antes, depois) }];
  });
}

export function registroRevisao(item, { acao, campos }) {
  if (!['guardar', 'reprovar'].includes(acao)) throw new EntradaInvalida('Escolha uma decisão válida.');
  const base = {
    esquema: ESQUEMA_REVISAO, consulta: item.chave, data: new Date().toISOString(), revisado_por: 'medico',
    classe: 'desenvolvimento', elegivel_treino: false, elegivel_prova: false, elegivel_avaliacao: false,
  };
  // Caso reprovado não guarda texto nenhum.
  if (acao === 'reprovar') return { ...base, situacao: 'reprovada' };
  if (!campos || typeof campos !== 'object' || Object.keys(campos).sort().join() !== [...nomes].sort().join()
      || nomes.some(n => typeof campos[n] !== 'string' || campos[n].length > 20_000)) throw new EntradaInvalida('Campos inválidos.');
  const mudou = nomes.filter(n => campos[n].trim() !== item.campos[n].atual.trim());
  return {
    ...base, situacao: mudou.length ? 'corrigida' : 'certa',
    tinha_transcricao: !!item.transcricao, ...(item.transcricao ? { transcricao_sha256: resumo256(item.transcricao) } : {}),
    erros: erros(item, campos),
    correcoes: Object.fromEntries(mudou.map(n => [n, { nexa: item.campos[n].nexa, antes: item.campos[n].atual, depois: campos[n].trim() }])),
  };
}

const ultimas = registros => new Map(registros.filter(r => r.esquema === ESQUEMA_REVISAO).map(r => [r.consulta, r]));

// Só contagens. É o único arquivo que o Codex e o Claude leem.
export function resumirRevisoes(registros, dia = new Date().toLocaleDateString('sv-SE')) {
  const pouco = n => n > 0 && n < 3 ? 'menos de 3' : n;
  const atuais = [...ultimas(registros).values()], por_campo = {};
  for (const { campo, tipo } of atuais.flatMap(r => r.erros || [])) {
    if (!CAMPOS_REVISAO[campo] || !TIPOS_ERRO.includes(tipo)) continue;
    (por_campo[campo] ??= {})[tipo] = (por_campo[campo][tipo] || 0) + 1;
  }
  for (const c of Object.values(por_campo)) for (const t of Object.keys(c)) c[t] = pouco(c[t]);
  const quantas = s => pouco(atuais.filter(r => r.situacao === s).length);
  return { gerado_em: dia, revisadas: pouco(atuais.length), certas: quantas('certa'), corrigidas: quantas('corrigida'), reprovadas: quantas('reprovada'), por_campo };
}

export async function consultasInventadas() {
  return JSON.parse(await readFile(new URL('exemplos-revisao.json', import.meta.url), 'utf8'));
}

export function criarRevisao({ conta, guarda, exemplos = consultasInventadas }) {
  let itens = [], indice = 0, inventado = false, etapa = 'entrar', ocupado = false;
  let decisoes = new Map();
  const visao = () => {
    const item = itens[indice], contar = s => [...decisoes.values()].filter(r => r.situacao === s).length;
    return {
      etapa, inventado, total: itens.length, posicao: indice + 1, pode_voltar: indice > 0,
      certas: contar('certa'), corrigidas: contar('corrigida'), reprovadas: contar('reprovada'),
      atual: etapa === 'revisar' ? { ...item, decisao: decisoes.get(item.chave)?.situacao || '', rotulos: CAMPOS_REVISAO } : null,
    };
  };
  function abrir(consultas, teste) {
    const feitas = teste ? new Map() : ultimas(guarda.ler());
    itens = prepararRevisao(consultas).filter(i => !feitas.has(i.chave));
    indice = 0; inventado = teste; decisoes = new Map();
    etapa = itens.length ? 'revisar' : 'fim';
  }
  function sair() { conta.sair(); itens = []; indice = 0; decisoes = new Map(); etapa = 'entrar'; }
  function andar(passo) {
    indice = Math.max(0, indice + passo);
    etapa = indice < itens.length ? 'revisar' : 'fim';
  }
  function atual(chave) {
    if (etapa !== 'revisar' || itens[indice].chave !== chave) throw new EntradaInvalida('A tela mudou. Confira a consulta e tente de novo.');
    return itens[indice];
  }
  return {
    visao, sair,
    async entrar(dados) {
      if (ocupado) throw new EntradaInvalida('Aguarde a leitura terminar.');
      ocupado = true;
      try {
        await conta.entrar(dados);
        abrir(await conta.lerParaRevisar(), false);
      } finally { conta.sair(); ocupado = false; } // o acesso à conta só dura a leitura
    },
    async experimentar() { abrir(await exemplos(), true); },
    decidir({ chave, acao, campos }) {
      const item = atual(chave), registro = registroRevisao(item, { acao, campos });
      if (!inventado) {
        guarda.acrescentar(registro);
        guarda.guardarResumo(resumirRevisoes(guarda.ler()));
      }
      decisoes.set(item.chave, registro);
      if (acao === 'guardar') for (const n of nomes) item.campos[n].atual = campos[n].trim();
      andar(1);
    },
    pular({ chave }) { atual(chave); andar(1); },
    voltar() { if (itens.length && indice > 0) andar(-1); },
  };
}
