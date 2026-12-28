// Checagem local de elementos. Cada recusa tem um único código, sem texto clínico.
const normalizar = texto => String(texto).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const ignorar = new Set('a o as os de da do das dos em no na nos nas ao aos com e que se eu ele ela me meu minha voce sua seu paciente refere relata apresenta informa afirmo afirmacao tenho tem tive teve sinto senti sou uso usa tomo toma fazer faco fez tomando usando algum alguma problema problemas cronico cronicos saude medicamento medicamentos remedio remedios medicacao medicacoes alergia alergias alergico alergica idade sexo anos ano ha faz quanto tempo desde durante cerca qual quais como pode dizer esta estou estar sim correto certa certo nao nego nega negou sem nem nunca nenhum nenhuma muito mais tambem apenas mesmo mesma essa esse isso um uma boa tarde dia noite obrigado obrigada bem sentindo diz dizer pergunto perguntando informou informado informada sinto sentindo dose doses tratamento medicamentoso comecou iniciou iniciou-se inicio lado lateralidade atualmente ainda continuo prescrito prescrita receitado receitada'.split(' '));
const negativo = /\b(?:nao|nego|nega|negou|sem|nem|nunca|nenhum[as]?)\b/;
const familiar = /\b(?:minh[ao]|meu|su[ao]|seu)\s+(?:mae|pai|filh[oa]|irma[oa]?|avo|marido|esposa)\b|\b(?:a mae|o pai|o irmao|a irma)\b/;
const uso = /\b(?:tomo|toma|uso|usa|usando|tomando|faco uso|medicamentos?|remedios?|medicac(?:ao|oes))\b/;
const alergia = /\balerg(?:ia[s]?|ic[oa]s?)\b/;
const lado = /^(?:esquerd|direit)$/;
const unidade = 'miligramas?|microgramas?|gramas?|mililitros?|mg|mcg|ug|µg|g|ml|ui|gotas?|comprimidos?|capsulas?|segundos?|minutos?|horas?|dias?|semanas?|mes|meses|anos?|min|h|d|vezes?|kg|cm|mm|%';
const medida = new RegExp('(?<![\\p{L}\\d])\\d+(?:[.,]\\d+|/\\d+)*(?:\\s*(?:' + unidade + ')(?![\\p{L}]))?', 'gu');
const dose = /^(?:mg|mcg|ug|g|ml|ui|gota|comprimido|capsula)$/;

function radical(palavra) {
  if (/^fratur(?:a|as|ei|ou|ado|ada)$/.test(palavra)) return 'fratura';
  if (/^pior(?:a|am|ou|ei|ar)$/.test(palavra)) return 'piora';
  if (/^melhor(?:a|am|ou|ei|ar)$/.test(palavra)) return 'melhora';
  if (/^esquerd[oa]s?$/.test(palavra)) return 'esquerd';
  if (/^direit[oa]s?$/.test(palavra)) return 'direit';
  if (/^(?:mulher|feminina|feminino)$/.test(palavra)) return 'feminino';
  if (/^(?:homem|masculina|masculino)$/.test(palavra)) return 'masculino';
  if (/^hipertens[oa]$/.test(palavra)) return 'hipertensao';
  if (/^dores$/.test(palavra)) return 'dor';
  return palavra.length > 4 && palavra.endsWith('s') ? palavra.slice(0, -1) : palavra;
}

function termos(texto) {
  return (texto.replace(medida, ' ').match(/[a-z]+/g) || []).filter(p => !ignorar.has(p)).map(radical);
}
function numeros(texto) {
  return [...texto.matchAll(medida)].map(([valor]) => {
    const [n, u = ''] = valor.trim().match(/^([\d.,/]+)\s*(.*)$/).slice(1);
    const un = { miligrama: 'mg', miligramas: 'mg', micrograma: 'mcg', microgramas: 'mcg', grama: 'g', gramas: 'g', mililitro: 'ml', mililitros: 'ml', h: 'hora', min: 'minuto', d: 'dia', mes: 'mes', meses: 'mes', vezes: 'vez', 'µg': 'ug' }[u] || u.replace(/s$/, '');
    return { n: n.replace(',', '.'), u: un };
  });
}
const chaveNumero = ({ n, u }) => n + ' ' + u;
const contem = (a, b) => b.every(t => a.includes(t));

// Vírgulas decimais, reações entre parênteses e doses ficam na mesma afirmação.
const frases = texto => normalizar(texto).split(/\.(?!\d)|[;!?\n]|\bmas\b|(?:,|\be\b)\s*(?=(?:nega|refere|relata|tenho|tem|tomo|uso|nao)\b)/g).map(t => t.trim()).filter(Boolean);
function elementos(texto, campo) {
  texto = texto.replace(/\bdose (?:nao informada|nao relatada|desconhecida)\b/g, '');
  const palavras = termos(texto);
  const lados = palavras.flatMap((p, i) => lado.test(p) ? [{ parte: (!palavras[i - 1] || palavras[i - 1] === 'dor') ? palavras[i + 1] : palavras[i - 1], lado: p }] : []);
  return { texto, campo, termos: palavras.filter(p => !lado.test(p)), lados, numeros: numeros(texto), negativa: negativo.test(texto) };
}

// Quando uma lista contém doses, mantém cada dose junto do respectivo nome.
const separarMedicacoes = texto => texto.split(/(?:,|\be\b)\s*(?=[a-z][a-z-]+\s+\d)/g);
function afirmacoes(conversa, fatos) {
  const falas = [];
  let pergunta = '', anterior = '', tipoAnterior = '';
  for (const linha of conversa.split(/\r?\n/)) {
    const [papel, ...partes] = linha.split(':');
    const texto = normalizar(partes.join(':')).trim();
    if (!texto) continue;
    const medico = normalizar(papel) === 'medico';
    const paciente = normalizar(papel) === 'paciente';
    const contexto = medico ? '' : pergunta;
    pergunta = '';
    if (texto.includes('?')) {
      if (medico) pergunta = texto.split('?').at(-2).trim();
      if (!medico) {
        const antes = texto.slice(0, texto.lastIndexOf('?')).split(/[.!;]/).slice(0, -1).join('.');
        for (const parte of frases(antes)) falas.push({ ...elementos(parte, ''), contexto: [], familiar: familiar.test(parte) });
      }
      continue;
    }
    if (!paciente && !medico && !/^(?:mae|pai|acompanhante)$/.test(normalizar(papel))) continue;
    const respostaSim = /^(?:sim|correto|isso|exato|nao)\s*[.,!]?$/.test(texto);
    const respostaCurta = /^(?:sim|nao|correto|isso|exato)\b/.test(texto);
    let bruto = texto;
    if (contexto && respostaSim) {
      const negada = /^nao/.test(texto) !== negativo.test(contexto);
      bruto = (negada ? 'nega ' : '') + contexto.replace(/\b(?:nao|nega|nego|sem)\b/g, '');
    }
    else if (contexto && respostaCurta && !termos(texto).length) bruto = (/^nao/.test(texto) ? 'nega ' : '') + contexto;
    else if (contexto && respostaCurta && /^sim\b/.test(texto) && !numeros(texto).length) bruto = contexto + ' ' + texto;
    // Pergunta sobre a dose retoma só o medicamento da fala imediatamente anterior.
    const dosePerguntada = /\bdose\b/.test(contexto);
    const assunto = dosePerguntada && tipoAnterior === 'medicacoes' && !termos(contexto).length ? anterior : contexto;
    const contextoMedicacao = dosePerguntada && fatos.some(f => f.campo === 'medicacoes' && f.termos.some(t => termos(assunto).includes(t)));
    const contextoReacao = /\b(?:reacao|reacoes)\b/.test(contexto) && tipoAnterior === 'alergias';
    let tipoAtual = '';
    for (const parte of frases(bruto)) {
      if (/^(?:sim|nao|correto|isso|exato)$/.test(parte)) continue;
      const tipo = alergia.test(parte) || alergia.test(assunto) || contextoReacao ? 'alergias' :
        uso.test(parte) || uso.test(assunto) || contextoMedicacao ? 'medicacoes' : '';
      tipoAtual = tipo || tipoAtual;
      // Uma pergunta não fornece números nem lateralidade a uma resposta livre.
      const complemento = assunto ? termos(assunto) : [];
      for (const trecho of tipo === 'medicacoes' ? separarMedicacoes(parte) : [parte]) {
        const a = elementos(trecho, tipo);
        if (tipo && !a.termos.length && a.numeros.length && complemento.length) a.termos = complemento;
        if (contextoReacao) a.termos = [...termos(anterior), ...a.termos];
        const primeiraPessoa = /^(?:eu\s+)?(?:tomo|uso|tenho|faco uso|sou)\b/.test(parte);
        falas.push({ ...a, contexto: complemento,
          familiar: familiar.test(parte) || familiar.test(assunto) || (!paciente && primeiraPessoa),
        });
      }
    }
    anterior = medico ? '' : texto;
    tipoAnterior = medico ? '' : tipoAtual;
  }
  return falas;
}

function fatosDe(prontuario) {
  return Object.entries(prontuario).flatMap(([campo, valor]) => {
    if (!valor || /^(?:nao relatado na consulta|indeterminado)$/i.test(normalizar(valor))) return [];
    return frases(campo === 'meta_idade_anos' ? valor + ' anos' : valor)
      .flatMap(t => campo === 'medicacoes' ? separarMedicacoes(t) : [t]).map(t => elementos(t, campo));
  });
}

const clinico = f => f.campo === 'medicacoes' || f.campo === 'alergias';
const oposto = { melhora: 'piora', piora: 'melhora', feminino: 'masculino', masculino: 'feminino' };
const combina = (f, a) => contem(a.termos, f.termos);

export function motivoRecusa(prontuario, conversa) {
  const fatos = fatosDe(prontuario), falas = afirmacoes(conversa, fatos);
  // Atribuição e acréscimos de medicamento/alergia têm prioridade sobre os números.
  if (falas.some(a => clinico(a) && a.familiar)) return 'sujeito_trocado';
  for (const a of falas.filter(clinico)) {
    const esperados = fatos.filter(f => f.campo === a.campo);
    if (a.negativa && esperados.some(f => !f.negativa) && (!a.termos.length || esperados.some(f => f.termos.some(t => a.termos.includes(t))))) return 'polaridade_trocada';
    const permitidos = esperados.filter(f => f.negativa === a.negativa).flatMap(f => f.termos);
    if (a.termos.some(t => !permitidos.includes(t)) || !esperados.length) return a.campo === 'alergias' ? 'alergia_a_mais' : 'medicamento_a_mais';
    const relacionados = esperados.filter(f => f.termos.length && combina(f, a));
    if (a.campo === 'medicacoes' && relacionados.length && a.numeros.some(n => dose.test(n.u)
        && !relacionados.some(f => f.numeros.some(p => chaveNumero(p) === chaveNumero(n))))) return 'dose_trocada';
  }
  for (const f of fatos) {
    const candidatas = falas.filter(a => !a.familiar && (!clinico(f) || a.campo === f.campo));
    const idade = f.campo === 'meta_idade_anos' || (!f.termos.length && f.numeros.some(n => n.u === 'ano'));
    const afins = candidatas.filter(a => combina(f, a) && (!idade || !/\b(?:ha|faz|desde)\s+\d/.test(a.texto)
      && a.numeros.some(n => n.u === 'ano')));
    if (afins.some(a => a.negativa !== f.negativa)) return 'polaridade_trocada';
    if (f.termos.some(t => oposto[t] && candidatas.some(a => a.termos.includes(oposto[t])
      && contem([...a.termos, ...a.contexto], f.termos.filter(p => p !== t))))) return 'polaridade_trocada';
    const certas = afins.filter(a => a.negativa === f.negativa);
    if (!certas.length && f.termos.length) return 'fato_ausente';
    for (const l of f.lados) {
      if (candidatas.some(a => a.lados.some(x => x.parte === l.parte && x.lado !== l.lado))) return 'lado_trocado';
      if (!certas.some(a => a.lados.some(x => x.parte === l.parte && x.lado === l.lado))) return 'lado_ausente';
    }
    if (!certas.length && f.negativa) return 'fato_ausente';
    for (const n of f.numeros) {
      const vinculadas = idade || clinico(f) ? certas :
        certas.concat(candidatas.filter(a => !a.termos.length && (a.contexto.length === 0 || a.contexto.some(t => f.termos.includes(t)))));
      const presentes = vinculadas.flatMap(a => a.numeros);
      if (presentes.some(p => chaveNumero(p) === chaveNumero(n))) continue;
      if (f.campo === 'medicacoes' && dose.test(n.u)) return presentes.some(p => dose.test(p.u) || !p.u) ? 'dose_trocada' : 'dose_ausente';
      return presentes.length ? 'numero_trocado' : 'numero_ausente';
    }
  }
  const esperados = new Set(fatos.flatMap(f => f.numeros.map(chaveNumero)));
  if (falas.some(a => a.numeros.some(n => !esperados.has(chaveNumero(n))))) return 'numero_a_mais';
  return null;
}
