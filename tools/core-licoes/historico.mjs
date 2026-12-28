import { readFile } from 'node:fs/promises';
import fecharDia from '../../nexa-fechar-dia.js';
import { CAMPOS, EntradaInvalida, conferirCaso, identificar, validarCaso } from './casos.mjs';

const { norm } = fecharDia;
const AUSENTE = 'NÃO RELATADO NA CONSULTA';
export const HISTORICO_REAL_LIGADO = false;
export const PROCEDENCIA = 'derivado de histórico, transformado';
export const TIPOS_ERRO = ['faltou', 'sobrou', 'trocou número/dose', 'trocou lado', 'trocou negativa', 'outro'];

const objeto = valor => valor && typeof valor === 'object' && !Array.isArray(valor);
const vazio = texto => !norm(texto) || norm(texto) === norm(AUSENTE);
const lados = /\b(?:direit[oa]s?|esquerd[oa]s?)\b/giu;
const numeros = /\d+(?:\s*[.,/\-]\s*\d+|\s+\d+)*/g;
const doses = /\d+(?:\s*[.,/\-]\s*\d+|\s+\d+)*(?:\s*(?:mg|mcg|µg|g|ml|ui|gotas?|comprimidos?|c[aá]psulas?)\b)?/giu;
const negativas = /\b(?:n[aã]o|nega[ms]?|negou|sem|nem|nunca|nenhum[as]?)\b/giu;
const relato = /\b(?:refere|relata|afirma|apresenta|tem|teve|sente|possui|usa|toma)\b/giu;
const palavras = texto => String(texto).toLocaleLowerCase('pt-BR').match(/\d+(?:[.,/\-]\d+)*|\p{L}+/gu) || [];

function contido(menor, maior) {
  let i = 0;
  for (const palavra of maior) if (palavra === menor[i]) i++;
  return i === menor.length && menor.length < maior.length;
}

function tipoErro(antes, depois) {
  if (vazio(antes)) return 'faltou';
  if (vazio(depois)) return 'sobrou';
  // Só classifica trocas quando o restante do texto é equivalente.
  const igualSem = re => norm(antes.replace(re, '#x#')) === norm(depois.replace(re, '#x#'));
  if (igualSem(doses)) return 'trocou número/dose';
  if (igualSem(lados)) return 'trocou lado';
  const semNegativa = texto => norm(texto.replace(negativas, '').replace(relato, ''));
  const polaridade = texto => norm(texto.replace(negativas, 'nega').replace(relato, ''));
  if ((antes.match(negativas) || depois.match(negativas)) && polaridade(antes) !== polaridade(depois)
      && semNegativa(antes) === semNegativa(depois)) return 'trocou negativa';
  const a = palavras(antes), b = palavras(depois);
  if (contido(a, b)) return 'faltou';
  if (contido(b, a)) return 'sobrou';
  return 'outro';
}

function compararRegistro(registro) {
  const meta = registro?.processing_meta;
  const original = meta?.originalNexaFields;
  if (registro?.sem_ia || meta?.sem_ia || !objeto(original) || !Object.keys(original).length || !objeto(registro.fields)) return null;
  const final = registro.fields;
  const mudancas = [];
  for (const campo of new Set([...Object.keys(original), ...Object.keys(final)])) {
    if (campo.startsWith('_')) continue;
    const antes = original[campo] ?? '', depois = final[campo] ?? '';
    // Campos preenchidos exclusivamente pelo médico, como exame e plano,
    // não são omissões da IA quando nunca foram gerados.
    if (!CAMPOS.includes(campo) && vazio(antes)) continue;
    if (typeof antes !== 'string' || typeof depois !== 'string' || norm(antes) === norm(depois) || (vazio(antes) && vazio(depois))) continue;
    mudancas.push({ campo, tipo: tipoErro(antes, depois) });
  }
  return mudancas;
}

// Resultado puro, sem identificadores, datas ou valores dos campos.
export function compararHistorico(registros) {
  return registros.map(compararRegistro).filter(mudancas => mudancas !== null);
}

export async function fonteInventada() {
  try {
    return JSON.parse(await readFile(new URL('../../tests/fixtures/core-licoes-historico-inventado.json', import.meta.url), 'utf8'));
  } catch {
    throw new EntradaInvalida('Não foi possível ler as consultas inventadas.');
  }
}

export async function fonteDaConta() {
  throw new EntradaInvalida('Leitura do histórico real desligada');
}

const temIdentificacao = texto => identificar(texto).length
  || /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\S+@\S+\.\S+/iu.test(texto);

function suspeito(registro) {
  // As datas e os identificadores estruturados nunca entram nos fatos. Checa todo
  // texto dos dois prontuários, inclusive campos que o gerador não aproveita.
  const textos = [...Object.values(registro.fields), ...Object.values(registro.processing_meta.originalNexaFields)];
  const identificadores = [registro.id, registro.user_id, registro.created_at, registro.updated_at]
    .filter(v => typeof v === 'string' && v.length >= 8);
  return textos.some(valor => objeto(valor) || Array.isArray(valor) || (typeof valor === 'string' && (temIdentificacao(valor)
    || identificadores.some(id => valor.includes(id)))));
}

const EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100 };
const extenso = Object.keys(EXTENSO).join('|');
const tempo = new RegExp(`\\b(\\d+(?:[.,]\\d+)?|(?:${extenso})(?: e (?:${extenso}))?)\\s*(segundos?|minutos?|horas?|dias?|semanas?|mês|meses|anos?|min|h|d)\\b`, 'giu');
const faixas = [[0, 1], [2, 5], [6, 11], [12, 17], [18, 29], [30, 39], [40, 49], [50, 59], [60, 69], [70, 79], [80, 89], [90, 99], [100, 130]];
function trocarIdade(idade) {
  const faixa = faixas.find(([min, max]) => idade >= min && idade <= max);
  if (!faixa || !Number.isInteger(idade)) throw new EntradaInvalida('Idade fora das regras de transformação.');
  return idade < faixa[1] ? idade + 1 : idade - 1;
}

function trocarLado(lado) {
  const novo = (/^direit/i.test(lado) ? 'esquerd' : 'direit') + lado.match(/[oa]s?$/i)[0].toLowerCase();
  if (lado === lado.toUpperCase()) return novo.toUpperCase();
  return /^\p{Lu}/u.test(lado) ? novo[0].toUpperCase() + novo.slice(1) : novo;
}

function transformarTexto(texto, idade, campo) {
  // Durações relativas equivalentes continuam equivalentes, inclusive em campos
  // diferentes. Frequência de remédios e doses são preservadas.
  const transformado = texto.replace(lados, trocarLado).replace(tempo, (trecho, qtd, unidade, pos, todo) => {
    const prefixo = todo.slice(0, pos);
    const sufixo = todo.slice(pos + trecho.length);
    const partes = qtd.toLowerCase().split(' e ');
    if (partes.length > 1 && (EXTENSO[partes[0]] < 20 || EXTENSO[partes[0]] % 10 || EXTENSO[partes[1]] >= 10)) throw new EntradaInvalida('Duração ambígua.');
    const n = /^\d/.test(qtd) ? Number(qtd.replace(',', '.')) : partes.reduce((soma, p) => soma + EXTENSO[p], 0);
    const duracao = /\b(?:há|faz|por|durante|desde|últimos?|cerca de|evolução de|duração de)\s*$/iu.test(prefixo);
    const abreviada = { h: 'horas', min: 'minutos', d: 'dias' }[unidade.toLowerCase()];
    unidade = abreviada || unidade;
    const anos = /^ano/i.test(unidade);
    const etaria = anos && !duracao && (n === idade || /\b(?:idade(?: de|:)?|paciente de|tem|aos|com)\s*$/iu.test(prefixo) || /^\s+de idade\b/iu.test(sufixo));
    if (/\b(?:a cada|cada)\s*$/iu.test(prefixo) || (/^hora/i.test(unidade) && /(?:\b(?:de|em|as)|às)\s*$/iu.test(prefixo) && !duracao)) return trecho;
    if (campo === 'medicacoes' && /\d+\s*\/\s*$/.test(prefixo) && /^hora/i.test(unidade)) return trecho;
    // Intervalos numéricos e horários ambíguos requerem tratamento específico.
    if (/\d\s*[-/–]\s*$|\d+\s+(?:a|e|em)\s*$/iu.test(prefixo) || /\b(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cento) e\s*$/iu.test(prefixo)
        || /^\s*(?:[-/–]|a\s+\d)/u.test(sufixo)) {
      throw new EntradaInvalida('Duração ambígua.');
    }
    if (etaria) {
      const nova = trocarIdade(n);
      return `${nova} ${nova === 1 ? 'ano' : 'anos'}`;
    }
    if (abreviada && !duracao) throw new EntradaInvalida('Duração abreviada ambígua.');
    if (campo === 'medicacoes' && !duracao) throw new EntradaInvalida('Duração de medicação ambígua.');
    if (n <= 0 || !Number.isFinite(n)) throw new EntradaInvalida('Duração fora das regras de transformação.');
    const nova = n * 2;
    const plural = /^m[eê]s/i.test(unidade) ? 'meses' : unidade.toLowerCase().replace(/s?$/, 's');
    return `${String(nova).replace('.', ',')} ${plural}`;
  });
  return transformado.replace(/\b(idade\s*(?:de\s+|:\s*)?)(\d{1,3})(?!\d|\s*anos?\b)/giu, (_, prefixo, n) => prefixo + trocarIdade(Number(n)))
    .replace(/\b(?:(?:desde (?:a |o )?|na |no ))?(anteontem|ontem|semana passada|semana retrasada|mês passado|ano passado|ano retrasado)\b/giu, (_, periodo) => {
    const dias = { ontem: 2, anteontem: 4, 'semana passada': 14, 'semana retrasada': 28, 'mês passado': 60, 'ano passado': 730, 'ano retrasado': 1460 };
    return `há ${dias[periodo.toLowerCase()]} dias`;
  });
}

function prontuarioFinal(fields) {
  const prontuario = {};
  for (const campo of CAMPOS) {
    const valor = fields[campo];
    if (valor !== undefined && valor !== null && typeof valor !== 'string') throw new EntradaInvalida('Campo inválido.');
    prontuario[campo] = valor?.trim() || (campo === 'meta_idade_anos' ? '' : campo === 'meta_sexo' ? 'INDETERMINADO' : AUSENTE);
  }
  if (vazio(prontuario.queixa_principal) || vazio(prontuario.hda)) throw new EntradaInvalida('Consulta incompleta.');
  return prontuario;
}

function transformar(prontuario) {
  const idade = prontuario.meta_idade_anos === '' ? undefined : Number(prontuario.meta_idade_anos);
  const novo = Object.fromEntries(CAMPOS.map(campo => [campo, campo.startsWith('meta_')
    ? prontuario[campo] : transformarTexto(prontuario[campo], idade, campo)]));
  if (idade !== undefined) {
    if (!/^\d{1,3}$/.test(prontuario.meta_idade_anos)) throw new EntradaInvalida('Idade inválida.');
    novo.meta_idade_anos = String(trocarIdade(idade));
  }
  // Usa o contrato do gerador, antes de enviar qualquer fato ao modelo.
  return validarCaso({ conversa: 'MÉDICO: Tudo bem?\nPACIENTE: Sim.', prontuario: novo }).prontuario;
}

const complementos = ['antecedentes', 'comorbidades', 'alergias', 'medicacoes', 'hda'];
const mesmo = (a, b, campo) => norm(a[campo]) === norm(b[campo]);
const termos = texto => palavras(texto).filter(p => p.length >= 4 && !/^(?:nega|relata|refere|paciente|demais|queixas|consulta|relatado|cerca|anos|dias|meses|semanas|horas|direit[oa]s?|esquerd[oa]s?)$/.test(p));

function* combinar(base, outra) {
  if (base === outra || (base.id != null && base.id === outra.id)) return;
  const a = base.prontuario, b = outra.prontuario;
  if (!mesmo(a, b, 'queixa_principal') || a.meta_sexo !== b.meta_sexo) return;
  const faixa = v => faixas.find(([min, max]) => Number(v) >= min && Number(v) <= max);
  if (a.meta_idade_anos && b.meta_idade_anos && faixa(a.meta_idade_anos) !== faixa(b.meta_idade_anos)) return;
  const tipos = new Set(base.mudancas.map(m => m.tipo));
  if (!outra.mudancas.some(m => tipos.has(m.tipo))) return;
  for (const campo of complementos) {
    if (vazio(b[campo]) || mesmo(a, b, campo) || base.mudancas.some(m => m.campo === campo)) continue;
    if (a.meta_idade_anos !== b.meta_idade_anos && /\b(?:idade|paciente de|\d+\s*anos?)\b/iu.test(b[campo])) continue;
    // É necessário um fato diferente vindo de cada consulta. A troca não pode
    // alterar o campo corrigido nem deixar referências ao complemento anterior.
    if (!CAMPOS.some(k => !k.startsWith('meta_') && k !== campo && !vazio(a[k]) && !mesmo(a, b, k))) continue;
    const resto = CAMPOS.filter(k => k !== campo && !(campo === 'hda' && k === 'queixa_principal')).flatMap(k => termos(a[k]));
    if ([...termos(a[campo]), ...termos(b[campo])].some(p => resto.includes(p))) continue;
    yield { ...a, [campo]: b[campo] };
  }
}

function contar(mudancas) {
  const contagem = Object.fromEntries(TIPOS_ERRO.map(tipo => [tipo, 0]));
  for (const { tipo } of mudancas) contagem[tipo]++;
  return contagem;
}

export function prepararHistorico(registros, quantidade = 5) {
  let recusados = 0;
  const seguros = [];
  for (const registro of registros) {
    const mudancas = compararRegistro(registro);
    if (!mudancas?.length) continue;
    try {
      if (suspeito(registro)) throw new EntradaInvalida('Possível identificação.');
      const prontuario = prontuarioFinal(registro.fields);
      if (!mudancas.some(m => CAMPOS.includes(m.campo))) throw new EntradaInvalida('Sem correção nos campos do gerador.');
      seguros.push({ id: registro.id, mudancas: mudancas.filter(m => CAMPOS.includes(m.campo)), prontuario });
    } catch {
      recusados++;
    }
  }
  const candidatos = [];
  for (const base of seguros) {
    if (candidatos.length >= quantidade) break;
    let pronto;
    for (const outra of seguros) {
      for (const combinado of combinar(base, outra)) {
        try {
          const prontuario = transformar(combinado);
          if (candidatos.some(c => CAMPOS.every(k => mesmo(c.prontuario, prontuario, k)))
              || seguros.some(c => CAMPOS.every(k => mesmo(c.prontuario, prontuario, k)))) continue;
          pronto = { prontuario, contagem_por_tipo: contar(base.mudancas) };
          break;
        } catch { /* combinação insegura: tenta outro complemento */ }
      }
      if (pronto) break;
    }
    if (pronto) candidatos.push(pronto);
    else recusados++;
  }
  return { candidatos, recusados };
}

// Checagem deliberadamente estrita: fatos completos (inclusive o vínculo entre
// medicamento e dose) devem aparecer em afirmações, com números preservados.
function frases(texto) {
  return texto.split(/(?<!\d)[.!;]|[.!;](?!\d)|\n|\bmas\b/iu).map(p => p.trim()).filter(Boolean);
}
function canon(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\b(?:nao (?:tenho|tive|sinto|senti|uso|tomo|apresento|ha|tem)|nunca (?:tive|tenho)|nego|negou|sem|nenhum[as]?)\b/g, 'nega')
    .replace(/\b(?:outras queixas)\b/g, 'demais queixas')
    .replace(/^(?:o |a )?paciente\s+(?:refere|relata|apresenta|informa|tem|toma|usa)\s+/g, '')
    .replace(/^paciente de\s+/g, '')
    .replace(/^(?:eu\s+)?(?:tenho|tive|sinto|senti|uso|tomo|sou|relato|refiro|faco uso de|minha idade e)\s+/g, '')
    .replace(/^homem$/, 'masculino').replace(/^mulher$/, 'feminino')
    .trim();
}

export function conversaContemFatos(prontuario, conversa) {
  let pergunta = '';
  const afirmacoes = conversa.split(/\r?\n/).flatMap(linha => {
    const fala = linha.slice(linha.indexOf(':') + 1);
    const medico = /^MÉDICO:/iu.test(linha);
    const partes = fala.split('?');
    const contexto = medico ? '' : pergunta;
    pergunta = medico && partes.length > 1 ? canon(partes.at(-2)) : '';
    // Uma pergunta sozinha não confirma um fato. Uma resposta pode aproveitar
    // o assunto perguntado imediatamente antes (medicação ou alergia).
    return frases(partes.at(-1)).map(texto => ({ texto: canon(texto), contexto, bruto: texto, medico }))
      .filter(a => !a.medico || !/^(?:eu\s+)?(?:tenho|tive|sinto|senti|uso|tomo|sou)\b/iu.test(a.bruto));
  });
  const prefixoAlergia = /^alergia\s+(?:aos?|as?)\s+/;
  const falaAlergia = a => prefixoAlergia.test(a.texto) || /\bnega alerg/.test(a.texto) || /alerg/.test(a.contexto);
  const falaMedicacao = a => /^(?:eu\s+)?(?:tomo|uso|faço uso de)\b|^paciente\s+(?:toma|usa)\b/iu.test(a.bruto)
    || /\bnega (?:uso|remedio|medicac|medicamento)/.test(a.texto) || /remedio|medicac|medicamento/.test(a.contexto);
  const textoAlergia = texto => norm(texto.replace(prefixoAlergia, ''));
  const fatosNumericos = CAMPOS.flatMap(campo => campo === 'meta_idade_anos'
    ? [`${prontuario[campo]} anos`, `${prontuario[campo]} ano`] : frases(prontuario[campo])).map(canon);
  for (const a of afirmacoes) {
    if (falaAlergia(a) && !frases(prontuario.alergias).some(f => textoAlergia(canon(f)) === textoAlergia(a.texto))) return false;
    if (falaMedicacao(a) && !frases(prontuario.medicacoes).some(f => norm(canon(f)) === norm(a.texto))) return false;
    if (/\d/.test(a.texto) && !fatosNumericos.some(f => textoAlergia(f) === textoAlergia(a.texto))) return false;
  }
  for (const campo of CAMPOS) {
    const valor = prontuario[campo];
    if (vazio(valor) || valor === 'INDETERMINADO') continue;
    const fatos = campo === 'meta_idade_anos' ? [`${valor} anos`, `${valor} ano`] : frases(valor);
    const presente = fato => afirmacoes.some(a => {
      const esperado = canon(fato);
      if (campo === 'alergias' && !/^nega\b/.test(esperado)) {
        return falaAlergia(a) && textoAlergia(a.texto) === textoAlergia(esperado);
      }
      if (campo === 'medicacoes' && !/^nega\b/.test(esperado)) {
        if (!falaMedicacao(a)) return false;
      }
      if (norm(a.texto) === norm(esperado)) return true;
      return campo === 'queixa_principal' && a.texto.startsWith(esperado + ' ');
    });
    if (campo === 'meta_idade_anos' ? !fatos.some(presente) : !fatos.every(presente)) return false;
    // Recusa uma negativa e sua afirmação contrária no mesmo caso.
    for (const fato of fatos.map(canon)) {
      const semNegacao = t => norm(t.replace(/\bnega\b/g, ''));
      if (afirmacoes.some(a => /\bnega\b/.test(a.texto) !== /\bnega\b/.test(fato) && semNegacao(a.texto) === semNegacao(fato))) return false;
      const oposto = fato.replace(/\b(melhora|piora)\b/g, t => t === 'melhora' ? 'piora' : 'melhora');
      if (oposto !== fato && afirmacoes.some(a => norm(a.texto) === norm(oposto))) return false;
    }
  }
  const esperados = new Set(Object.values(prontuario).flatMap(v => (v.match(numeros) || []).map(norm)));
  const lado = l => l.toLowerCase().replace(/[oa]s?$/, '');
  const ladosEsperados = new Set(Object.values(prontuario).flatMap(v => (v.match(lados) || []).map(lado)));
  return (conversa.match(numeros) || []).every(n => esperados.has(norm(n)))
    && afirmacoes.every(a => (a.texto.match(lados) || []).every(l => ladosEsperados.has(lado(l))));
}

export async function gerarDoHistorico({ fonte, gerar, quantidade, signal }) {
  const conferirCancelamento = () => { if (signal.aborted) throw new EntradaInvalida('Geração cancelada.'); };
  conferirCancelamento();
  let preparados;
  try {
    const registros = await fonte();
    conferirCancelamento();
    preparados = prepararHistorico(registros, quantidade);
  } catch {
    conferirCancelamento();
    throw new EntradaInvalida('Não foi possível preparar as consultas inventadas.');
  }
  const { candidatos } = preparados;
  let { recusados } = preparados;
  const prontos = [];
  if (!candidatos.length) return { prontos, recusados };
  let resultado;
  try {
    resultado = await gerar({ fatos: candidatos.map(c => ({ ...c.prontuario })), quantidade: candidatos.length, signal });
    conferirCancelamento();
  } catch {
    conferirCancelamento();
    throw new EntradaInvalida('Não foi possível criar as conversas. Confira o modelo e o Python locais.');
  }
  for (const [i, candidato] of candidatos.entries()) {
    try {
      const resposta = Array.isArray(resultado?.casos) && resultado.casos.length <= candidatos.length ? resultado.casos[i] : null;
      if (!objeto(resposta) || Object.keys(resposta).length !== 1 || typeof resposta.conversa !== 'string' || temIdentificacao(resposta.conversa)) throw new Error();
      const caso = validarCaso({ conversa: resposta.conversa, prontuario: candidato.prontuario });
      if (!conversaContemFatos(caso.prontuario, caso.conversa) || prontos.some(p => p.original.conversa === caso.conversa)) throw new Error();
      const alertas = conferirCaso(caso);
      prontos.push({ original: caso, sugerido: caso, campos_ajustados: [], alertas_original: alertas, alertas_sugerido: alertas,
        contagem_por_tipo: candidato.contagem_por_tipo });
    } catch {
      recusados++;
    }
  }
  return { prontos, recusados };
}
