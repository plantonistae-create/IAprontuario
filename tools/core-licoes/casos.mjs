import { CAMPOS, ajustar, revisar, negativas } from '../core-texto-local/ajustar.mjs';

export { CAMPOS };
export const MAX_VARIACOES = 10;
export const MAX_LICAO = 1000;
export const MAX_FALA = 10000;
export const MAX_CAMPO = 3000;

export class EntradaInvalida extends Error {}

const padroesIdentificacao = [
  // Rótulo próprio: vale também para o histórico, que ignora só os padrões de "nome próprio" abaixo.
  ['Possível identificação por nome', /(?<!\p{L})(?:nome(?:[ \t]+d[aeo][ \t]+(?:paciente|m[aã]e|pai))?[ \t]*[:=][ \t]*|(?:paciente[ \t]+(?:de|com)[ \t]+nome|se[ \t]+chama|chama-se|chamad[oa]|me[ \t]+chamo|(?:meu|seu)[ \t]+nome[ \t]+[eé])[ \t]+)\p{L}/iu],
  ['Possível nome próprio depois de paciente, dona ou seu', /\b(?:(?:paciente|Paciente|PACIENTE)[ \t]+(?!(?:REFERE|RELATA|APRESENTA|INFORMA|NEGA|AFIRMA|TEM|TEVE|SENTE|DE|COM|SEM|USA|TOMA)(?![\p{L}\p{M}'’-]))|(?:dona|Dona|DONA|seu|Seu|SEU)[ \t]+)(?:chamad[oa][ \t]+)?\p{Lu}[\p{L}'’-]+/u],
  ['Possível nome próprio depois de paciente, dona ou seu', /\b(?:paciente|dona|seu)[ \t]+(?:ana|maria|jo[aã]o|jos[eé]|joana|joaquim|pedro|paulo|lucas|carlos|francisco|ant[oô]nio|fernanda|juliana|mariana|beatriz|roberto|j[uú]lia|gabriel)\b/iu],
  ['Possível CPF', /(?<!\d)\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[-.\s]?\d{2}(?!\d)/u],
  ['Possível CPF', /\bCPF\s*[:=]?\s*\d/iu],
  ['Possível telefone', /(?<!\d)(?:\+?55[\s.-]?)?(?:\(\d{2}\)\s*|\d{2}[\s.-]?)?\d{4,5}[-.\s]?\d{4}(?!\d)/u],
  ['Possível telefone', /\b(?:telefone|celular|whatsapp|contato|tel\.)\s*[:=]?\s*\+?\d/iu],
  ['Possível data completa', /(?<!\d)(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})(?!\d)/u],
  ['Possível data completa', /\b\d{1,2}\s+de\s+(?:janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+\d{2,4}\b/iu],
  ['Possível endereço', /\b(?:rua|avenida|alameda|travessa|estrada|logradouro|rodovia|praça|av\.|r\.)\s+(?:[\p{L}\d][\p{L}\d'-]*)(?:\s|[,.;!?]|$)/iu],
  ['Possível endereço', /\b(?:endere[çc]o|CEP)\s*[:=]\s*\S|(?<!\d)\d{5}-\d{3}(?!\d)/iu],
  ['Possível nome de hospital', /\b(?:[Hh][Oo][Ss][Pp][Ii][Tt][Aa][Ll]|[Cc][Ll][ÍíIi][Nn][Ii][Cc][Aa])\s+(?:[Dd][EeOoAa][Ss]?\s+)?\p{Lu}[\p{L}'’-]+/u],
  ['Possível nome de hospital', /\bhospital[ \t]+(?:municipal|estadual|regional|universit[aá]rio|geral|s[aã]o|santa|santo|(?:da|do|das|dos|de)[ \t]+\p{L}+|albert|s[ií]rio)\b|\bsanta casa\b/iu],
];

export function identificar(texto, { historico = false } = {}) {
  const normalizado = String(texto).normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '');
  return [...new Set(padroesIdentificacao.filter(([aviso, padrao]) => !(historico && aviso.includes('nome próprio')) && padrao.test(normalizado)).map(([aviso]) => aviso))];
}

function exigirSemIdentificacao(texto, opcoes) {
  const avisos = identificar(texto, opcoes);
  if (avisos.length) throw new EntradaInvalida(avisos.join('. ') + '. Retire os dados identificáveis e tente novamente.');
}

export function validarPedido(pedido) {
  if (typeof pedido?.licao !== 'string' || !pedido.licao.trim() || pedido.licao.length > MAX_LICAO) {
    throw new EntradaInvalida('Escreva uma lição curta, de até 1.000 caracteres.');
  }
  const quantidade = validarQuantidade(pedido.quantidade);
  const licao = pedido.licao.trim();
  exigirSemIdentificacao(licao);
  return { licao, quantidade };
}

export function validarQuantidade(valor) {
  const quantidade = valor ?? 5;
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAX_VARIACOES) {
    throw new EntradaInvalida('Escolha de 1 a 10 variações.');
  }
  return quantidade;
}

function chavesExatas(objeto, chaves) {
  return objeto !== null && typeof objeto === 'object' && !Array.isArray(objeto)
    && Object.keys(objeto).length === chaves.length
    && chaves.every(chave => Object.hasOwn(objeto, chave));
}

export function validarCaso(caso, opcoes) {
  if (!chavesExatas(caso, ['conversa', 'prontuario'])) throw new EntradaInvalida('O caso precisa conter conversa e prontuário.');
  if (typeof caso.conversa !== 'string' || !caso.conversa.trim() || caso.conversa.length > MAX_FALA) {
    throw new EntradaInvalida('A conversa deve ter até 10.000 caracteres e não pode estar vazia.');
  }
  const conversa = caso.conversa.trim();
  const linhas = conversa.split(/\r?\n/).filter(linha => linha.trim());
  if (!linhas.every(linha => /^(?:MÉDICO|PACIENTE|ACOMPANHANTE|MÃE|PAI):\s*\S/iu.test(linha))
    || !linhas.some(linha => /^MÉDICO:/iu.test(linha))
    || !linhas.some(linha => /^(?:PACIENTE|ACOMPANHANTE|MÃE|PAI):/iu.test(linha))) {
    throw new EntradaInvalida('Cada fala deve começar com MÉDICO:, PACIENTE:, ACOMPANHANTE:, MÃE: ou PAI:. Inclua os dois lados da conversa.');
  }
  if (!chavesExatas(caso.prontuario, CAMPOS)) throw new EntradaInvalida('O prontuário precisa conter os oito campos previstos.');
  const prontuario = {};
  for (const campo of CAMPOS) {
    const valor = caso.prontuario[campo];
    if (typeof valor !== 'string' || valor.length > MAX_CAMPO || (campo !== 'meta_idade_anos' && !valor.trim())) {
      throw new EntradaInvalida('Preencha os campos do prontuário com texto (até 3.000 caracteres). A idade pode ficar vazia.');
    }
    prontuario[campo] = valor.trim();
  }
  if (!['MASCULINO', 'FEMININO', 'INDETERMINADO'].includes(prontuario.meta_sexo)) {
    throw new EntradaInvalida('Use MASCULINO, FEMININO ou INDETERMINADO para o sexo.');
  }
  if (prontuario.meta_idade_anos && (!/^\d{1,3}$/.test(prontuario.meta_idade_anos) || Number(prontuario.meta_idade_anos) > 130)) {
    throw new EntradaInvalida('A idade deve ser um número de anos entre 0 e 130, ou ficar vazia.');
  }
  exigirSemIdentificacao(conversa, opcoes);
  for (const valor of Object.values(prontuario)) exigirSemIdentificacao(valor, opcoes);
  return { conversa, prontuario };
}

export function conferirCaso(caso) {
  const { conversa, prontuario } = caso;
  // revisar já inclui negativas; a união evita repetir avisos.
  return [...new Set([...revisar(prontuario, conversa), ...negativas(prontuario, conversa)])];
}

/* O modelo erra o formato com frequência: aproveita os casos válidos e conta os recusados, sem completar nada. */
export function prepararCasos(casos, quantidade) {
  if (!Array.isArray(casos) || casos.length > quantidade) {
    throw new EntradaInvalida('O modelo não devolveu os casos no formato esperado.');
  }
  const vistos = new Set();
  const prontos = [];
  let motivo = '';
  for (const caso of casos) {
    try {
      const original = validarCaso(caso);
      if (vistos.has(original.conversa)) throw new EntradaInvalida('O modelo repetiu uma conversa.');
      const sugerido = validarCaso({ conversa: original.conversa, prontuario: ajustar(original.prontuario, original.conversa) });
      vistos.add(original.conversa);
      prontos.push({
        original, sugerido,
        campos_ajustados: CAMPOS.filter(campo => original.prontuario[campo] !== sugerido.prontuario[campo]),
        alertas_original: conferirCaso(original),
        alertas_sugerido: conferirCaso(sugerido),
      });
    } catch (erro) {
      if (!(erro instanceof EntradaInvalida)) throw erro;
      motivo ||= erro.message;
    }
  }
  if (!prontos.length) throw new EntradaInvalida((motivo || 'O modelo não devolveu nenhum caso.') + ' Tente gerar novamente.');
  return { prontos, recusados: quantidade - prontos.length };
}
