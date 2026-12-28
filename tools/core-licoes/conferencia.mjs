// Conferência local do roteiro, com vocabulário pequeno e versionado.
export const VERSAO_ROTEIRO = 'roteiro-por-fato/1';
const normalizar = t => String(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100 };
const unidade = 'miligramas?|microgramas?|gramas?|mililitros?|mg|mcg|ug|µg|g|ml|ui|gotas?|comprimidos?|capsulas?|segundos?|minutos?|horas?|dias?|semanas?|meses|mes|anos?|min|h|d|vezes?|graus?|°c|kg|cm|mm|%';
const medida = new RegExp('(?<![\\p{L}\\d])\\d+(?:[.,]\\d+|[/\\-]\\d+)*(?:\\s*(?:' + unidade + ')(?![\\p{L}]))?', 'gu');
const numeroEscrito = new RegExp('\\b(' + Object.keys(EXTENSO).filter(p => p === normalizar(p)).join('|') + ')(?: e (um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?\\b', 'g');
const negativo = /\b(?:nao|nego|nega|negou|negando|sem|nem|nunca|nenhum[as]?|nada)\b/;
const familiar = /\b(?:mae|pai|filh[oa]s?|irma[oa]s?|av[oa]s?|marido|esposa|familia|familiar(?:es)?|tio|tia|avo|net[oa])\b/g;
const lado = /^(?:esquerda|direita|bilateral)$/;
const uso = /\b(?:tomo|toma|uso|usa|usando|tomando|medicamentos?|remedios?|medicac(?:ao|oes))\b/;
const alergia = /\balerg(?:ia[s]?|ic[oa]s?)\b/;
const dose = /^(?:mg|mcg|ug|g|ml|ui|gota|comprimido|capsula)$/;
// Inclui sintomas comuns dos roteiros locais do Radar. Outros termos novos
// também são recusados, salvo as palavras de ligação e perguntas abaixo.
const acrescimos = /^(?:forte|fraco|leve|moderado|intenso|piora|melhora|evolucao|reacao|urticaria|febre|vomito|dispneia|cefaleia|tosse|catarro|coriza|diarreia|nausea|edema|disuria|odinofagia|prurido|tontura|desmaio|sangue|convulsao|chiado|mancha|fraqueza|calafrio|dor|trauma|queda|rigidez|conduta|exame|prescricao)$/;
const sinonimos = [
  [/\b(?:cefaleia|dor de cabeca)\b/g, 'cefaleia'],
  [/\b(?:emese|vomitos?|vomitei|vomitou|vomitar)\b/g, 'vomito'],
  [/\b(?:dispneia|falta de ar)\b/g, 'dispneia'],
  [/\b(?:diarreia|intestino solto)\b/g, 'diarreia'],
  [/\b(?:nauseas?|enjoo[s]?|enjoada|enjoado)\b/g, 'nausea'],
  [/\b(?:edema|inchaco|inchad[oa]s?)\b/g, 'edema'],
  [/\b(?:disuria|ardencia (?:ao|para|pra) urinar|arde (?:ao|para|pra) urinar)\b/g, 'disuria'],
  [/\b(?:odinofagia|dor (?:de garganta|ao engolir|para engolir|pra engolir))\b/g, 'odinofagia'],
  [/\b(?:prurido|coceira|coceiras)\b/g, 'prurido'],
  [/\b(?:pirexia|febre)\b/g, 'febre'],
];
const ignorar = new Set('a o as os de da do das dos em no na nos nas ao aos com e que se eu voce sua seu suas seus me meu minha paciente refere relata apresenta informa tenho tem tive teve sinto senti sente sou uso usa tomo toma fazer faco fez tomando usando algum alguma problema problemas saude cronico cronica cronicos cronicas comorbidade comorbidades doenca doencas medicamento medicamentos remedio remedios medicacao medicacoes alergia alergias alergico alergica idade sexo ha faz quanto quantos quantas tempo desde durante qual quais como quando compreendo pode poderia dizer contar me falar aconteceu acontecendo trouxe duracao posso ajudar esta estou estar estava sim correto certa certo isso exato nao nego nega negou negando sem nem nunca nenhum nenhuma nada outra outras outro outros demais queixa queixas sintoma sintomas mais tambem essa esse isto um uma boa obrigado obrigada sentindo pergunta pergunto informou informado informada dose doses tratamento medicamentoso comecou comecei dura duram inicio lado lateralidade atualmente historico antecedente antecedentes algum ja vez vezes teve relato coisa alguma acompanha associada associado principal previo previa existente refiro refere negativo so somente alimento alimentos substancia substancias diariamente hoje agora ainda senhor senhora entao certeza'.split(' '));

function radical(p) {
  if (/^fratur(?:a|as|ei|ou|ado|ada)$/.test(p)) return 'fratura';
  if (/^pior(?:a|am|ou|ei|ar|ando|ava)$/.test(p)) return 'piora';
  if (/^melhor(?:a|am|ou|ei|ar|ando|ava)$/.test(p)) return 'melhora';
  if (/^esquerd[oa]s?$/.test(p)) return 'esquerda';
  if (/^direit[oa]s?$/.test(p)) return 'direita';
  if (/^(?:mulher|feminina|feminino)$/.test(p)) return 'feminino';
  if (/^(?:homem|masculina|masculino)$/.test(p)) return 'masculino';
  if (/^hipertens[oa]$/.test(p)) return 'hipertensao';
  if (/^estend(?:er|o|e|endo)$/.test(p)) return 'estender';
  if (/^dobr(?:ar|o|a|ando)$/.test(p)) return 'dobrar';
  if (/^caminh(?:ar|o|a|ando)$/.test(p)) return 'caminhar';
  if (/^urin(?:ar|o|a|ando)$/.test(p)) return 'urinar';
  if (/^continu(?:a|o|amente)$/.test(p)) return 'continuo';
  if (/^(?:fortes?|fracas?|fracos?|leves?|intens[oa]s?|moderad[oa]s?)$/.test(p)) return p.replace(/s$/, '').replace(/a$/, 'o');
  if (p === 'dores') return 'dor';
  return p.length > 4 && p.endsWith('s') ? p.slice(0, -1) : p;
}

const unicos = a => [...new Set(a)];
const falta = (esperados, presentes) => esperados.some(t => !presentes.includes(t));
function numerosEmAlgarismos(t) {
  return t.replace(numeroEscrito, (trecho, a, b, pos, todo) => {
    if (b && (EXTENSO[a] < 20 || EXTENSO[a] % 10)) return trecho;
    if (/^um[ a]?$/.test(a) && !b && !new RegExp('^\\s*(?:' + unidade + ')(?![a-z])').test(todo.slice(pos + trecho.length))) return trecho;
    return String(EXTENSO[a] + (b ? EXTENSO[b] : 0));
  });
}
function numeros(t) {
  return [...numerosEmAlgarismos(t).matchAll(medida)].map(([valor]) => {
    const [, n, u] = valor.trim().match(/^([\d.,/\-]+)\s*(.*)$/);
    const un = { miligrama: 'mg', miligramas: 'mg', micrograma: 'mcg', microgramas: 'mcg', grama: 'g', gramas: 'g', mililitro: 'ml', mililitros: 'ml', h: 'hora', min: 'minuto', d: 'dia', mes: 'mes', meses: 'mes', vezes: 'vez', 'µg': 'ug', '°c': 'grau' }[u] || u.replace(/s$/, '');
    return { n: n.replace(',', '.'), u: un };
  });
}
const chaveNumero = ({ n, u }) => n + ' ' + u;

// A substância vem antes da reação. Nomes e doses não passam pelo dicionário.
const substancia = t => t.split(/\(|,|:|\s[-–—]\s|\b(?:com|reacao)\b/)[0];
function termos(t, tipo) {
  t = numerosEmAlgarismos(t.replace(/\b(?:boa (?:tarde|noite)|bom dia)\b/g, '')).replace(medida, ' ').replace(/\bdose (?:nao informada|nao relatada|desconhecida)\b/g, '');
  if (tipo !== 'medicacoes') for (const [de, para] of sinonimos) t = t.replace(de, para);
  return unicos((t.match(/[a-z]+/g) || []).filter(p => !ignorar.has(p)).map(p => tipo === 'medicacoes' && !/^continu/.test(p) ? p : radical(p)));
}
function palavrasExatas(t) {
  return (numerosEmAlgarismos(t.replace(/\b(?:boa (?:tarde|noite)|bom dia)\b/g, '')).replace(medida, ' ').match(/[a-z]+/g) || []).filter(p => !ignorar.has(p));
}
function elementos(texto, tipo) {
  const t = normalizar(texto).replace(/\bdose (?:nao informada|nao relatada|desconhecida)\b/g, '');
  const palavras = termos(t, tipo);
  const familiares = unicos(t.match(familiar) || []);
  return {
    termos: palavras.filter(p => !lado.test(p)),
    numeros: numeros(t),
    lados: palavras.filter(p => lado.test(p)),
    polaridade: negativo.test(t) ? 'negativa' : 'positiva',
    sujeito: familiares.length ? familiares : ['paciente'],
    exatos: tipo === 'medicacoes' ? palavrasExatas(t).filter(p => !/^continu/.test(p)) : tipo === 'alergias' ? palavrasExatas(substancia(t)) : [],
  };
}

// Não separa vírgula decimal ou conteúdo de parênteses.
const partes = (texto, re) => texto.split(re).map(t => t.trim()).filter(Boolean);
const frases = t => partes(t, /\.(?!\d)|[;\n]+/);
const virgulas = t => partes(t, /,(?!\d)(?![^()]*\))/);
const lista = t => partes(t, /,(?!\d)(?![^()]*\))|\s+(?:e|nem)\s+(?![^()]*\))/i);
// Separa conjunções de listas, mantendo números compostos escritos por extenso.
function itensLista(t) {
  return lista(t.replace(/\b(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa) e (?:um|uma|dois|duas|três|tres|quatro|cinco|seis|sete|oito|nove)\b/gi, m => m.replace(/ e /i, '§')))
    .map(p => p.replaceAll('§', ' e '));
}
function hda(texto) {
  const blocos = [];
  let fechamento = false;
  for (const frase of frases(texto)) {
    let grupo = [], prefixo = '', quantidade = 0;
    const guardar = () => {
      if (grupo.length) blocos.push(grupo.join(', '));
      grupo = [];
      quantidade = 0;
    };
    for (const trecho of virgulas(frase).flatMap(t => partes(t, /\s+(?:e|mas)\s+(?=(?:nega|sem|não tem|não refere|refere|relata|apresenta|afirma|tem|sente)\b)/i))) {
      if (/^(?:sem|nega) (?:demais|outras) queixas$/i.test(trecho)) { guardar(); fechamento = true; continue; }
      const negacao = trecho.match(/^(?:paciente\s+)?(?:nega|sem|não tem|não refere)\s+/i);
      if (negacao || /^(?:refere|relata|apresenta|afirma|tem|sente|associad[oa])\b/i.test(trecho)) {
        if (negacao || prefixo) guardar();
        prefixo = negacao?.[0] || '';
      }
      if (prefixo) {
        guardar();
        for (const item of itensLista(negacao ? trecho.slice(prefixo.length) : trecho)) blocos.push(prefixo + item);
      } else {
        const itens = itensLista(trecho);
        if (quantidade + itens.length > 3) guardar();
        if (itens.length > 3) {
          for (let i = 0; i < itens.length; i += 3) blocos.push(itens.slice(i, i + 3).join(' e '));
        } else {
          grupo.push(trecho);
          quantidade += itens.length;
        }
      }
    }
    guardar();
  }
  return [...blocos.map(texto => ['hda', texto]), ...(fechamento ? [['fechamento', 'Sem demais queixas']] : [])];
}

function listaClinica(texto, tipo) {
  const negacao = texto.match(/^(?:nega|sem)\s+(?:(?:uso de|alergia a)\s+)?/i);
  if (negacao) return listaClinica(texto.slice(negacao[0].length), tipo).map(t => negacao[0] + t);
  if (tipo === 'medicacoes') {
    return frases(texto).flatMap(t => itensLista(t).reduce((itens, parte) => {
      if (itens.length && /^(?:dose\b|\d|a cada\b|de \d|vezes?\b|pela\b|à[s]?\b|ao\b)/iu.test(parte)) itens[itens.length - 1] += ', ' + parte;
      else itens.push(parte);
      return itens;
    }, []));
  }
  if (tipo === 'alergias') return frases(texto).flatMap(t => {
    // Reações em parênteses ou introduzidas por "com" ficam na substância.
    const partes = virgulas(t);
    return partes.reduce((itens, parte) => {
      if (itens.length && /^(?:com|reação|reacao|urticária|coceira|prurido|manchas|anafilaxia|edema|inchaço|vermelhidão)\b/i.test(parte)) itens[itens.length - 1] += ', ' + parte;
      else itens.push(...(/\bcom\b/i.test(parte) ? [parte] : itensLista(parte)));
      return itens;
    }, []);
  });
  return frases(texto).flatMap(virgulas);
}
export function montarBlocos(prontuario) {
  const blocos = [], contexto = termos(normalizar(prontuario.queixa_principal || ''));
  for (const tipo of ['queixa_principal', 'hda', 'comorbidades', 'antecedentes', 'medicacoes', 'alergias', 'meta_idade_anos', 'meta_sexo']) {
    const texto = prontuario[tipo]?.trim();
    if (!texto || /^(?:nao relatado na consulta|indeterminado)[.]?$/i.test(normalizar(texto))) continue;
    const itens = tipo === 'hda' ? hda(texto) :
      (tipo === 'queixa_principal' || tipo.startsWith('meta_') ? [tipo === 'meta_idade_anos' ? texto + ' anos' : texto] : listaClinica(texto, tipo))
        .map(t => [tipo, t]);
    for (const [campo, fato] of itens) blocos.push({ n: blocos.length + 1, tipo: campo, texto: fato, contexto, elementos: elementos(fato, campo) });
  }
  return blocos;
}

const perguntas = {
  queixa_principal: 'O que você está sentindo?',
  hda: 'Pode me contar mais?', fechamento: 'Mais alguma coisa?',
  comorbidades: 'Tem alguma doença crônica?', antecedentes: 'E quanto ao seu histórico de saúde?',
  medicacoes: 'Usa algum medicamento?', alergias: 'Tem alguma alergia?',
  meta_idade_anos: 'Qual a sua idade?', meta_sexo: 'Qual o seu sexo?',
};
// Paciente não fala em linguagem de prontuário.
export function falaLeiga(texto) {
  return texto.replace(/\bneg[ao] (?:o )?uso de\b/gi, 'não faço uso de').replace(/\bneg[ao]\b(?=\s+\p{L})/giu, 'não tenho')
    .replace(/\bn[ãa]o,? sem demais queixas\b/gi, 'não, só isso').replace(/^sem demais queixas\b/i, 'Não, só isso')
    .replace(/\brefir[oa]\b|\brefere\b/gi, 'tenho').replace(/^(sim,? )teve\b/i, '$1tive')
    .replace(/^masculino\b/i, 'Masculino').replace(/^feminino\b/i, 'Feminino').replace(/^\p{Ll}/u, l => l.toUpperCase());
}
export function falaSegura(bloco) {
  const { n, tipo, texto } = bloco;
  let fato = texto === texto.toUpperCase() ? texto.toLowerCase() : texto;
  fato = fato.replace(/^paciente\s+/i, '').replace(/^(?:refere|relata|apresenta|afirma|tem|sente)\s+/i, '')
    .replace(/^(?:nega|sem|não tem|não refere)\s+/i, 'Não tenho ')
    .replace(/^de (\d+ anos)$/i, 'Tenho $1');
  const negativo = bloco.elementos.polaridade === 'negativa';
  const minuscula = t => t[0]?.toLowerCase() + t.slice(1);
  if (!bloco.elementos.sujeito.includes('paciente')) fato = fato.replace(/^(mae|mãe|irmã|tia|avó|filha)\b/i, 'Minha $1')
    .replace(/^(pai|irmão|tio|avô|filho)\b/i, 'Meu $1');
  if (tipo === 'medicacoes') fato = fato.replace(/[,; ]*\(?dose (?:não informada|não relatada|desconhecida)\)?/gi, '');
  if (tipo === 'alergias' && !negativo) fato = fato.replace(/^alergia a\s+/i, '').replace(/\s*\(([^)]+)\)/g, ', com $1');
  const prefixos = { queixa_principal: 'Tenho ', comorbidades: 'Tenho ', antecedentes: 'Tive ', medicacoes: 'Uso ', alergias: 'Tenho alergia a ', meta_idade_anos: 'Tenho ', meta_sexo: 'Sou do sexo ' };
  if (tipo === 'fechamento') fato = 'Não';
  else if (!bloco.elementos.sujeito.includes('paciente')) return { n, medico: perguntas[tipo], paciente: fato.replace(/[.!?]+$/, '') + '.' };
  else if (tipo === 'medicacoes' && negativo) fato = 'Não uso ' + fato.replace(/^Não (?:tenho|uso|tomo)\s+(?:uso de\s+)?/i, '');
  else if (!negativo && !/^(?:tenho|tive|uso|tomo|sou)\b/i.test(fato) && prefixos[tipo]) fato = prefixos[tipo] + (['medicacoes', 'alergias'].includes(tipo) ? fato : minuscula(fato));
  else if (tipo === 'hda' && !negativo && !/^(?:tenho|tive|piora|melhora|há|associad[oa]|\d)\b/i.test(fato)) fato = 'Tenho ' + minuscula(fato);
  if (tipo === 'hda' && negativo && /^Não tenho /.test(fato)) return { n, medico: 'Tem ' + fato.slice(10).replace(/[.!?]+$/, '') + '?', paciente: 'Não.' };
  return { n, medico: perguntas[tipo], paciente: fato.replace(/[.!?]+$/, '') + '.' };
}

export function conferirBloco(bloco, fala) {
  if (!fala || Object.keys(fala).length !== 3 || fala.n !== bloco.n ||
      !['medico', 'paciente'].every(k => typeof fala[k] === 'string' && fala[k].trim() && !/[\r\n:]/.test(fala[k]))) return 'formato_ou_identificacao';
  const { tipo, elementos: esperado } = bloco;
  const q = normalizar(fala.medico), r = normalizar(fala.paciente);
  let pergunta = q, resposta = r;
  // Uma unidade explícita na pergunta pode completar uma resposta numérica curta.
  const unidadePerguntada = q.match(new RegExp('\\b(?:quant[oa]s?|em)\\s+(' + unidade + ')(?![a-z])'));
  const respostaNumerica = r.trim().replace(/[.!?]$/, '');
  if (/^(?:\d+(?:[.,]\d+)?|[a-z]+(?: e [a-z]+)?)$/.test(respostaNumerica)
      && (unidadePerguntada || tipo === 'meta_idade_anos' && /\bidade\b/.test(q))) {
    const u = unidadePerguntada?.[1] || 'anos';
    const completada = respostaNumerica + ' ' + u;
    if (numeros(completada).length === 1) {
      resposta = completada;
      if (unidadePerguntada) pergunta = q.replace(unidadePerguntada[0], ' ');
    }
  }
  const juntos = pergunta + ' ' + resposta;
  const atual = elementos(juntos, tipo);
  if (falta(atual.sujeito, esperado.sujeito) || falta(esperado.sujeito, atual.sujeito) || /\b(?:ele|ela|dele|dela)\b/.test(r)) return 'sujeito_trocado';
  // A resposta explícita prevalece sobre a formulação da pergunta.
  const afirmacao = /\b(?:tenho|tive|uso|tomo|sinto|sou|estou|piora|melhora)\b/;
  const negativas = negativo.test(r);
  const afirmativas = partes(r, /[.!;,]+|\bmas\b|\be\s+(?=(?:tenho|tive|uso|tomo|sinto|sou|estou)\b)/).some(p => !negativo.test(p) && afirmacao.test(p));
  if (negativas && afirmativas) return 'polaridade_trocada';
  const negativa = negativas || (!afirmacao.test(r) && /^\s*(?:sim|isso|correto|exato)\b/.test(r) && negativo.test(q));
  if (negativa !== (esperado.polaridade === 'negativa') || /\b(?:nao nego|nao nego que|nao neguei)\b/.test(r)) return 'polaridade_trocada';
  if (tipo === 'fechamento') return termos(juntos, tipo).length || atual.numeros.length || atual.lados.length || uso.test(juntos) || alergia.test(juntos)
    || !/\b(?:mais|outr[oa]s?|demais)\b/.test(q) ? 'fato_a_mais' : null;
  if (falta(esperado.lados, atual.lados)) return atual.lados.length ? 'lado_trocado' : 'lado_ausente';
  if (falta(atual.lados, esperado.lados) || esperado.lados.length > 1 && esperado.lados.join() !== atual.lados.join()) return 'lado_trocado';
  const a = atual.numeros.map(chaveNumero), e = esperado.numeros.map(chaveNumero);
  if (falta(e, a)) {
    if (tipo === 'medicacoes' && esperado.numeros.some(n => dose.test(n.u) && !a.includes(chaveNumero(n)))) return atual.numeros.length ? 'dose_trocada' : 'dose_ausente';
    return a.length ? 'numero_trocado' : 'numero_ausente';
  }
  if (falta(a, e)) return 'numero_a_mais';
  const exatos = palavrasExatas(juntos);
  if (falta(esperado.exatos, exatos)) return 'fato_ausente';
  if (tipo === 'alergias' && exatos.some(t => !esperado.exatos.includes(t) && esperado.exatos.some(e => radical(e) === radical(t)))) return 'alergia_a_mais';
  if (tipo !== 'medicacoes' && uso.test(tipo === 'alergias' ? r : juntos) && !uso.test(normalizar(bloco.texto))) return 'medicamento_a_mais';
  if (tipo !== 'alergias' && alergia.test(juntos) && !alergia.test(normalizar(bloco.texto))) return 'alergia_a_mais';
  if ((tipo === 'medicacoes' && !uso.test(juntos)) || (tipo === 'alergias' && !alergia.test(juntos))
      || (tipo === 'comorbidades' && !esperado.termos.length && !/\b(?:comorbidade[s]?|doenca[s]?|problema[s]?)\b/.test(juntos))) return 'fato_ausente';
  const temReacao = tipo === 'alergias' && substancia(normalizar(bloco.texto)) !== normalizar(bloco.texto);
  const extras = atual.termos.filter(t => !esperado.termos.includes(t) && !(temReacao && t === 'reacao'));
  const naResposta = termos(resposta, tipo);
  // Assunto da queixa pode ser retomado. Na pergunta, palavra comum não é fato novo;
  // em remédio e alergia, qualquer termo desconhecido continua recusado.
  const restrito = ['medicacoes', 'alergias'].includes(tipo);
  const novos = extras.filter(t => restrito
    || (!bloco.contexto?.includes(t) && (naResposta.includes(t) || acrescimos.test(t))));
  if (novos.some(t => acrescimos.test(t))) return 'fato_a_mais';
  if (novos.length) return tipo === 'medicacoes' ? 'medicamento_a_mais' : tipo === 'alergias' ? 'alergia_a_mais' : 'fato_a_mais';
  if (falta(esperado.termos, atual.termos)) return 'fato_ausente';
  // Uma resposta sem confirmação nem fato não valida o que só foi perguntado.
  if (!termos(resposta, tipo).length && !numeros(resposta).length && !/\b(?:sim|nao|nego|nunca|nenhum[as]?|nada|correto|isso|exato|tenho|tive|uso|tomo|sinto|sou)\b/.test(r)) return 'fato_ausente';
  return null;
}
