import { readFile } from 'node:fs/promises';
import { montarBlocos, conferirBloco, falaSegura, falaLeiga, EXTENSO, VERSAO_ROTEIRO } from './conferencia.mjs';
import { fonteDaConta } from './conta.mjs';
export { fonteDaConta };
import fecharDia from '../../nexa-fechar-dia.js';
import { palavrasFrequentes, motivoTexto } from './filtro-historico.mjs';
import { CAMPOS, EntradaInvalida, conferirCaso, validarCaso } from './casos.mjs';

const { norm } = fecharDia;
const AUSENTE = 'NÃO RELATADO NA CONSULTA';
// Leitura local do próprio histórico autorizada pelo dono em 28/12/2026.
export const RESUMO_REAL_LIGADO = true;
export const CASOS_REAIS_LIGADOS = false; // só o dono pode ligar após revisar
export const PROCEDENCIA = 'derivado de histórico, transformado';
export const TIPOS_ERRO = ['faltou', 'sobrou', 'trocou número/dose', 'trocou lado', 'trocou negativa', 'outro'];

const objeto = valor => valor && typeof valor === 'object' && !Array.isArray(valor);
export const vazio = texto => !norm(texto) || norm(texto) === norm(AUSENTE);
const lados = /\b(?:direit[oa]s?|esquerd[oa]s?)\b/giu;
const doses = /\d+(?:\s*[.,/\-]\s*\d+|\s+\d+)*(?:\s*(?:mg|mcg|µg|g|ml|ui|gotas?|comprimidos?|c[aá]psulas?)\b)?/giu;
const negativas = /\b(?:n[aã]o|nega[ms]?|negou|sem|nem|nunca|nenhum[as]?)\b/giu;
const relato = /\b(?:refere|relata|afirma|apresenta|tem|teve|sente|possui|usa|toma)\b/giu;
const palavras = texto => String(texto).toLocaleLowerCase('pt-BR').match(/\d+(?:[.,/\-]\d+)*|\p{L}+/gu) || [];

function contido(menor, maior) {
  let i = 0;
  for (const palavra of maior) if (palavra === menor[i]) i++;
  return i === menor.length && menor.length < maior.length;
}

export function tipoErro(antes, depois) {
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

function motivoRegistro(registro, frequentes) {
  const campos = [registro.fields, registro.processing_meta.originalNexaFields];
  const identificadores = [registro.id, registro.user_id, registro.created_at, registro.updated_at]
    .filter(v => typeof v === 'string' && v.length >= 8);
  for (const [campo, valor] of campos.flatMap(Object.entries)) {
    if (objeto(valor) || Array.isArray(valor) || typeof valor === 'string' && identificadores.some(id => valor.includes(id))) return 'formato_ou_identificacao';
    if (campo === 'meta_idade_anos' && Number(valor) > 89) return 'idade';
    if (typeof valor === 'string') {
      const motivo = motivoTexto(valor, frequentes, campo);
      if (motivo) return motivo;
    }
  }
  return null;
}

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
  return validarCaso({ conversa: 'MÉDICO: Tudo bem?\nPACIENTE: Sim.', prontuario: novo }, { historico: true }).prontuario;
}

const complementos = ['antecedentes', 'comorbidades', 'alergias', 'medicacoes', 'hda'];
const termos = texto => palavras(texto).filter(p => p.length >= 4 && !/^(?:nega|relata|refere|paciente|demais|queixas|consulta|relatado|cerca|anos|dias|meses|semanas|horas|direit[oa]s?|esquerd[oa]s?)$/.test(p));

function* combinar(base, outra) {
  if (base === outra || (base.id != null && base.id === outra.id)) return;
  const a = base.prontuario, b = outra.prontuario;
  const mesmo = campo => base.normais[campo] === outra.normais[campo];
  if (!mesmo('queixa_principal') || a.meta_sexo !== b.meta_sexo) return;
  const faixa = v => faixas.find(([min, max]) => Number(v) >= min && Number(v) <= max);
  if (a.meta_idade_anos && b.meta_idade_anos && faixa(a.meta_idade_anos) !== faixa(b.meta_idade_anos)) return;
  const tipos = new Set(base.mudancas.map(m => m.tipo));
  if (!outra.mudancas.some(m => tipos.has(m.tipo))) return;
  for (const campo of complementos) {
    if (outra.vazios.has(campo) || mesmo(campo) || base.mudancas.some(m => m.campo === campo)) continue;
    if (a.meta_idade_anos !== b.meta_idade_anos && /\b(?:idade|paciente de|\d+\s*anos?)\b/iu.test(b[campo])) continue;
    // É necessário um fato diferente vindo de cada consulta. A troca não pode
    // alterar o campo corrigido nem deixar referências ao complemento anterior.
    if (!CAMPOS.some(k => !k.startsWith('meta_') && k !== campo && !base.vazios.has(k) && !mesmo(k))) continue;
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

export function prepararHistorico(registros, quantidade = 5, frequentes = palavrasFrequentes(registros)) {
  let recusados = 0;
  const motivos = {};
  const recusar = motivo => { recusados++; motivos[motivo] = (motivos[motivo] || 0) + 1; };
  const seguros = [];
  for (const registro of registros) {
    const mudancas = compararRegistro(registro);
    if (!mudancas?.length) continue;
    const motivo = motivoRegistro(registro, frequentes);
    if (motivo) { recusar(motivo); continue; }
    try {
      const prontuario = prontuarioFinal(registro.fields);
      if (!mudancas.some(m => CAMPOS.includes(m.campo))) throw new EntradaInvalida('Sem correção nos campos do gerador.');
      seguros.push({ id: registro.id, mudancas: mudancas.filter(m => CAMPOS.includes(m.campo)), prontuario,
        normais: Object.fromEntries(CAMPOS.map(k => [k, norm(prontuario[k])])),
        vazios: new Set(CAMPOS.filter(k => vazio(prontuario[k]))),
      });
    } catch {
      recusar('preparacao');
    }
  }
  const candidatos = [];
  const assinatura = p => JSON.stringify(CAMPOS.map(k => norm(p[k])));
  const existentes = new Set(seguros.map(c => assinatura(c.prontuario)));
  const chaveGrupo = p => JSON.stringify([norm(p.queixa_principal), p.meta_sexo]);
  const grupos = new Map();
  const equivalentes = new Map();
  for (const seguro of seguros) {
    // Dois representantes de prontuários e correções idênticos bastam para
    // garantir que a combinação venha de consultas distintas.
    const chave = JSON.stringify([seguro.prontuario, seguro.mudancas]);
    const anteriores = equivalentes.get(chave) || [];
    if (anteriores.length >= 2 || anteriores.some(a => a.id != null && a.id === seguro.id)) continue;
    anteriores.push(seguro);
    equivalentes.set(chave, anteriores);
    const grupo = chaveGrupo(seguro.prontuario);
    if (!grupos.has(grupo)) grupos.set(grupo, []);
    grupos.get(grupo).push(seguro);
  }
  const criados = new Set();
  for (const base of seguros) {
    if (candidatos.length >= quantidade) break;
    let pronto;
    for (const outra of grupos.get(chaveGrupo(base.prontuario)) || []) {
      for (const combinado of combinar(base, outra)) {
        try {
          const prontuario = transformar(combinado);
          if (Object.entries(prontuario).some(([campo, texto]) => motivoTexto(texto, frequentes, campo))) continue;
          const chave = assinatura(prontuario);
          if (criados.has(chave) || existentes.has(chave)) continue;
          criados.add(chave);
          pronto = { prontuario, contagem_por_tipo: contar(base.mudancas) };
          break;
        } catch { /* combinação insegura: tenta outro complemento */ }
      }
      if (pronto) break;
    }
    if (pronto) candidatos.push(pronto);
    else recusar('preparacao');
  }
  return { candidatos, recusados, motivos };
}

const CAMPOS_RESUMO = [...CAMPOS, 'hipotese_diagnostica', 'orientacoes_alta', 'sugestoes_perguntas', 'exame_fisico', 'sinais_vitais', 'conduta'];

export function resumirHistorico(registros, dia = new Date().toLocaleDateString('sv-SE')) {
  const por_campo = {};
  // Consulta sem mudança não prova acerto: a correção pode ter sido feita fora do NEXA.
  let corrigidas = 0;
  for (const mudancas of compararHistorico(registros)) {
    if (mudancas.some(m => CAMPOS_RESUMO.includes(m.campo))) corrigidas++;
    for (const { campo, tipo } of mudancas) {
      if (!CAMPOS_RESUMO.includes(campo)) continue;
      const contagens = por_campo[campo] ??= {};
      contagens[tipo] = (contagens[tipo] || 0) + 1;
    }
  }
  // Ensaio da geração, só em números: quantas consultas virariam caso e por que as outras não.
  const { candidatos, motivos } = prepararHistorico(registros, registros.length);
  const aproveitamento = { virariam_caso: candidatos.length, ...motivos };
  for (const contagens of [...Object.values(por_campo), aproveitamento]) {
    for (const tipo of Object.keys(contagens)) if (contagens[tipo] > 0 && contagens[tipo] < 3) contagens[tipo] = 'menos de 3';
  }
  const consultas_corrigidas = corrigidas > 0 && corrigidas < 3 ? 'menos de 3' : corrigidas;
  return { gerado_em: dia, consultas_lidas: registros.length, consultas_corrigidas, por_campo, aproveitamento };
}

export async function gerarDoHistorico({ fonte, gerar, quantidade, signal, aoLer = () => {} }) {
  const conferirCancelamento = () => { if (signal.aborted) throw new EntradaInvalida('Geração cancelada.'); };
  conferirCancelamento();
  let preparados, frequentes;
  try {
    const registros = await fonte(signal);
    conferirCancelamento();
    aoLer(resumirHistorico(registros));
    frequentes = palavrasFrequentes(registros);
    preparados = prepararHistorico(registros, quantidade, frequentes);
  } catch {
    conferirCancelamento();
    throw new EntradaInvalida('Não foi possível ler ou preparar as consultas. Confira a origem e a pasta de guarda.');
  }
  const { candidatos } = preparados;
  let { recusados } = preparados;
  const prontos = [];
  const { motivos } = preparados;
  if (!candidatos.length) return { prontos, recusados, motivos };
  const roteiros = candidatos.map(c => montarBlocos(c.prontuario));
  let resultado;
  try {
    resultado = await gerar({ roteiros, quantidade: candidatos.length, signal });
    conferirCancelamento();
  } catch {
    conferirCancelamento();
    throw new EntradaInvalida('Não foi possível criar as conversas. Confira o modelo e o Python locais.');
  }
  for (const [i, candidato] of candidatos.entries()) {
    let motivo = 'formato_ou_identificacao';
    try {
      const resposta = Array.isArray(resultado?.casos) && resultado.casos.length <= candidatos.length ? resultado.casos[i] : null;
      const blocos = roteiros[i];
      const falas = objeto(resposta) && Object.keys(resposta).length === 1
        && Array.isArray(resposta.blocos) && resposta.blocos.length <= blocos.length ? resposta.blocos : [];
      const trocas = {};
      const substituicoes = [];
      const pares = blocos.map((bloco, pos) => {
        const fala = objeto(falas[pos]) && typeof falas[pos].paciente === 'string' ? { ...falas[pos], paciente: falaLeiga(falas[pos].paciente) } : falas[pos];
        // Fala com possível identificação ou palavra incomum é trocada pela do programa.
        const erro = conferirBloco(bloco, fala) || motivoTexto(fala.medico, frequentes, bloco.tipo) || motivoTexto(fala.paciente, frequentes, bloco.tipo);
        if (!erro) return fala;
        trocas[erro] = (trocas[erro] || 0) + 1;
        substituicoes.push({ n: bloco.n, motivo: erro });
        return falaSegura(bloco);
      });
      const trocados = substituicoes.length;
      if (trocados > blocos.length / 2) {
        motivo = Object.keys(trocas).sort((a, b) => trocas[b] - trocas[a])[0];
        throw new Error();
      }
      const conversa = ['MÉDICO: Olá!', ...pares.flatMap(f => ['MÉDICO: ' + f.medico.trim(), 'PACIENTE: ' + f.paciente.trim()])].join('\n');
      const recusa = conversa.split('\n').map(t => motivoTexto(t, frequentes)).find(Boolean);
      if (recusa) { motivo = recusa; throw new Error(); }
      const caso = validarCaso({ conversa, prontuario: candidato.prontuario }, { historico: true });
      if (prontos.some(p => p.original.conversa === caso.conversa)) { motivo = 'repetida'; throw new Error(); }
      const alertas = conferirCaso(caso);
      prontos.push({ original: caso, sugerido: caso, campos_ajustados: [], alertas_original: alertas, alertas_sugerido: alertas,
        contagem_por_tipo: candidato.contagem_por_tipo,
        roteiro: { versao: VERSAO_ROTEIRO, total: blocos.length, trocados, motivos: trocas, substituicoes } });
    } catch {
      recusados++;
      const tipo = motivo || 'formato_ou_identificacao';
      motivos[tipo] = (motivos[tipo] || 0) + 1;
    }
  }
  return { prontos, recusados, motivos };
}
