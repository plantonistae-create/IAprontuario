import { DRUGS, THIRD_PARTY } from '../../../core/lexicon/pt-br.mjs';
import Roteiros from '../../../nexa-radar-roteiros.js';

import { normal, palavras, numeros, tokensNumericos } from '../../core-texto-local/numeros.mjs';
export { normal, numeros };

const plano = s => palavras(s).join(' ');
const TIPOS = ['sintoma', 'doenca', 'passado', 'remedio', 'alergia', 'familia', 'idade', 'sexo'];
const NEG = /\b(?:nao|nunca|nem|nada|nega|nego|nenhum[a]?|sem)\b/;
const CURTA = /^(?:nao|nunca|nada|nenhum[a]?|nego)$/;
const DUVIDA = /\b(?:nao sei|talvez|acho que|nao lembro|nao tenho certeza|pode ser|nao acredito)\b/;
const PARENTE = new RegExp('\\b(?:' + THIRD_PARTY.filter(p => !/filh/.test(p)).join('|') + '|minha filha|minha prima|meu primo|meu filho|meu companheiro|minha companheira|minha mulher|meu esposo|meu neto|minha neta|minha sogra|meu sogro|minha cunhada|meu cunhado|(?:o|a) (?:marido|esposa|irmao|irma|avo|tio|tia)|(?:seu|sua) (?:mae|pai|marido|esposa|irmao|irma|avo|tio|tia|filho|filha)|familia(?:r|res)?|parentes?)\\b');
const CRONICA = /\b(?:rinite|asma|hipertens\w*|pressao alta|diabet\w*|osteoporose|epilepsia|crohn|hipotireoidismo|hipertireoidismo|bronquite|enxaqueca|doenca cronica)\b/;
const ANTIGO = /\b(?:ja (?:tive|teve|fiz|fez|operei|operou|fui|foi)|antig\w*|anterior\w*|no passado|(?:ano|mes|semana) passad[oa]|quando tinha|fiz|fez|na infancia|ha (?:\w+ ){0,4}(?:anos|meses|semanas)|faz (?:\w+ ){0,4}(?:anos|meses|semanas)|operei|operou|fui internad[oa]|foi internad[oa])\b/;
// Termos do vocabulário local de perguntas e das travas de texto. Cada regra
// curta tem um único alvo; alternativas distintas precisam de negação própria.
const ALVOS = [
  ['sintoma', 'febre', /\bfebr\w*\b/], ['sintoma', 'calafrios', /\bcalafrio[s]?\b/],
  ['sintoma', 'vômitos', /\bvomit\w*\b/], ['sintoma', 'diarreia', /\bdiarreia\b/],
  ['sintoma', 'tosse', /\btoss\w*\b/], ['sintoma', 'falta de ar', /\b(?:falta de ar|dispneia)\b/],
  ['sintoma', 'sangue nas fezes', /\bsangue\b.*\b(?:fezes|coco|papel|vaso)\b/],
  ['sintoma', 'sangue na urina', /\bsangue\b.*\b(?:urina|xixi)\b/],
  ['sintoma', 'dor no peito', /\b(?:dor (?:no|do) peito|dor toracica)\b/],
  ['sintoma', 'dor de cabeça', /\b(?:dor de cabeca|cefaleia)\b/],
  ['sintoma', 'enjoo', /\b(?:enjoo|nausea)\b/], ['sintoma', 'zumbido', /\bzumbido\b/],
  ['sintoma', 'formigamento', /\bformig\w*\b/], ['sintoma', 'fraqueza', /\bfraqueza\b/],
  ['sintoma', 'dor nas costas', Roteiros.BANCO.dorcostas[3].ask],
  ['sintoma', 'corrimento', /\bcorrimento\b/], ['sintoma', 'tabagismo', Roteiros.BANCO.fuma[3].ask], ['sintoma', 'gravidez', /\b(?:gravida|gravidez|gestante)\b/], ['sintoma', 'manchas na pele', Roteiros.BANCO.manchas[3].ask],
  ['sintoma', 'alteração da visão', /\balterac\w* (?:na|da) visao\b/],
  ['sintoma', 'secreção no ouvido', /\b(?:liquido|secrecao|pus)\b.*\bouvido\b/],
  ['doenca', 'comorbidades', /\b(?:comorbidade[s]?|doenca[s]?|problema[s]? de saude)\b/],
  ['passado', 'cirurgias', /\b(?:cirurg\w*|operou|operei)\b/], ['passado', 'internações', /\bintern\w*\b/],
  ['alergia', 'alergias', /\balerg\w*\b/], ['remedio', 'medicações', /\b(?:remedio[s]?|medicamento[s]?|medicac\w*)\b/],
  ...['dorcorpo', 'desmaio', 'chiado', 'convulsao', 'palpita', 'ardencia', 'rouco', 'engolir'].map(id => {
    const [nome, , , regra] = Roteiros.BANCO[id];
    return ['sintoma', nome.toLocaleLowerCase('pt-BR'), regra.ask];
  }),
  ['doenca', 'hipertensão arterial', /\bpressao alta\b/],
  ...['asma', 'rinite', 'diabetes', 'hipertensão'].map(t => ['doenca', t, new RegExp('\\b' + normal(t) + '\\w*\\b')]),
];
const SAUDE = /\b(?:dor|doi|doendo|fisgada|colic\w*|ouvido|nariz|escorr\w*|coriza|inch\w*|mancha\w*|placas|fezes|banheiro|evacu\w*|garganta|tont\w*|febr\w*|temperatura|vomit\w*|tosse|falta de ar|sangue|coceira|cansac\w*|enjoo|nausea|remedio|medic\w*|alerg\w*|reacao|cirurg\w*|fratura|quebr\w*|doenca|comorbidade|anos|sexo|melhor\w*|pior\w*|incomod\w*|dorm\w*|espirr\w*|mg|miligramas|microgramas)\b/;
const saude = t => SAUDE.test(t) || CRONICA.test(t) || ALVOS.some(([, , re]) => re.test(t)) || DRUGS.some(d => palavras(t).includes(d));
export const pergunta = t => /\?\s*$/.test(t) || /^(?:e |agora )?(?:me conte|me conta|me explica|me mostre|me diga|me fala|quantos anos|quantas vezes|qual a sua idade|onde exatamente|desde quando|voce (?:teve|tem|sentiu|sente|usa|toma|esta|consegue)|ja (?:teve|operou|passou)|(?:tem|teve|sentiu|percebeu) algum[a]?|(?:tem|teve|sentiu) (?:febre|calafrio|falta de ar|tosse|vomit\w*))\b/.test(normal(t));
const interrogacao = t => pergunta(t) && !/^(?:eu |posso |sera que |mae, posso|meu |minha )/.test(normal(t));

// Divida perguntas de respostas inclusive quando o Whisper as junta numa linha.
// Preserve decimais, correções e respostas compostas na mesma fala.
function falas(conversa) {
  return conversa.split(/\r?\n/).flatMap(linha => linha.match(/[^?]+\??/g) || []).map(t => t.trim()).filter(Boolean);
}
// Pequena tolerância: uma palavra funcional abreviada, inserida ou retirada,
// ou uma letra repetida em palavra longa. Nunca se aproxima número ou negação.
const FILLER = /^(?:o|a|os|as|um|uma|e|bem|eu)$/;
function igual(a, b) {
  return a === b || (/^\d/.test(a) && a.replace(',', '.') === b.replace(',', '.')) || (/^(?:tomo|toma)$/.test(a) && /^(?:tomo|toma)$/.test(b)) || (a.length >= 5 && b.length >= 5 && !/^(?:nao|nunca|direit|esquerd)/.test(a) && a.replace(/(.)\1+/g, '$1') === b.replace(/(.)\1+/g, '$1'));
}
function contem(texto, trecho) {
  const a = tokensNumericos(texto), b = tokensNumericos(trecho);
  if (!b.length) return false;
  for (let i = 0; i < a.length; i++) {
    let j = i, k = 0, dif = 0;
    while (j < a.length && k < b.length) {
      if (igual(a[j], b[k])) { j++; k++; }
      else if (dif === 0 && FILLER.test(a[j]) && b.length >= 4) { j++; dif++; }
      else if (dif === 0 && FILLER.test(b[k]) && b.length >= 4) { k++; dif++; }
      else break;
    }
    if (k === b.length) return true;
  }
  return false;
}
const CORRECAO = /(?:[,.;]\s*|\s+)\b(?:opa|pera(?:i)?|espera|n[aã]o,? foi|n[aã]o,? era|quer dizer|corrigindo)\b\s*[,;:]?\s*/gi;
function corrigido(texto) {
  const partes = texto.split(CORRECAO);
  return partes.length > 1 ? partes.at(-1) : texto;
}
const HORA = /(?:[àa] noite|de manhã|pela manhã|[àa] tarde|de madrugada)\b/gi;
const LADO = /\b(?:direit[oa]s?|esquerd[oa]s?)\b/g;
const DIA = /\b(?:segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)\b/g;
function corrigirFato(fato, fala) {
  const ultima = corrigido(fala);
  if (ultima === fala) return fato;
  for (const re of [LADO, DIA]) {
    const atual = normal(ultima).match(re), antes = normal(fala).match(re);
    if (atual?.length === 1 && antes?.length > 1) {
      const trocas = new RegExp(re.source + '(?:\\s+e\\s+' + re.source + ')?', 'gi');
      fato = fato.replace(trocas, atual[0]);
      if (re === DIA) fato = fato.replace(HORA, h => normal(ultima).includes(normal(h)) ? h : '');
    }
  }
  return fato.trim();
}
function fonteCorrigida(fala) {
  const ultima = corrigido(fala);
  if (ultima === fala) return fala;
  let anterior = fala.slice(0, fala.lastIndexOf(ultima));
  if (normal(ultima).match(LADO)) anterior = anterior.replace(new RegExp(LADO.source, 'gi'), '');
  if (normal(ultima).match(DIA)) anterior = anterior.replace(new RegExp(DIA.source, 'gi'), '').replace(HORA, '');
  if (numeros(ultima).length) anterior = anterior.split(/[,.;]/)[0].replace(/\d+(?:[,.]\d+)?|\b[\p{L}]+\b/gu, p => numeros(p).length ? '' : p);
  return anterior + ' ' + ultima;
}

// Palavras relevantes do fato precisam de apoio textual no contexto associado.
// Flexões comuns e poucas equivalências clínicas explícitas, sem aproximação semântica.
const grupos = [
  ['tabagismo', /^(?:fum[ao]|fumante|tabag\w*)$/], ['gravidez', /^(?:gravida|gravidez|gestante|gestacao)$/], ['ardencia', /^ard\w*$/], ['urina', /^(?:urin\w*|xixi)$/], ['dor', /^(?:dor\w*|doi|doendo|fisgada|dolor\w*|aperta)$/], ['vomito', /^vomit\w*$/],
  ['evacuacao', /^(?:evacu\w*|fezes)$/], ['liquida', /^(?:liquid\w*|agua)$/],
  ['cirurgia', /^(?:cirurg\w*|oper\w*)$/], ['internacao', /^intern\w*$/], ['apendice', /^apendic\w*$/], ['fratura', /^(?:fratur\w*|quebr\w*)$/],
  ['doenca', /^(?:doenc\w*|comorbid\w*)$/], ['nasal', /^(?:nariz|nasal)$/],
  ['inchaço', /^inch\w*$/], ['reacao', /^(?:reac\w*|alerg\w*)$/], ['piora', /^pior\w*$/],
  ['melhora', /^(?:melhor\w*|alivi\w*)$/], ['direita', /^direit[oa]s?$/], ['esquerda', /^esquerd[oa]s?$/],
  ['febre', /^febr\w*$/], ['grau', /^graus?$/], ['reclamar', /^reclam\w*$/], ['medicacao', /^(?:remedio\w*|medicamento\w*|medicac\w*)$/],
  ['mg', /^(?:mg|miligramas?)$/], ['mcg', /^(?:mcg|microgramas?)$/], ['g', /^(?:g|gramas?)$/], ['ml', /^(?:ml|mililitros?)$/],
  ['mae', /^mae$/], ['asma', /^(?:asma|asmatic[oa])$/], ['colica', /^colicas?$/],
  ['inicio', /^(?:comec\w*|aparec\w*|inicio)$/], ['fala', /^fal(?:a|o|ar|ando)$/],
  ['muito', /^(?:bastante|muito)$/], ['sono', /^(?:sono|dorm\w*)$/],
  ['movimento', /^(?:moviment\w*|endireit\w*)$/], ['dificuldade', /^(?:dific\w*)$/],
  ['parado', /^(?:parar|parad[oa])$/], ['espirro', /^espirr\w*$/],
  ['dormir', /^(?:dormir|dormindo)$/],
  ['problema', /^(?:problema\w*)$/], ['vez', /^(?:vez|vezes)$/], ['mes', /^(?:mes|meses)$/],
];
const canon = p => grupos.find(([, re]) => re.test(p))?.[0] || p.replace(/s$/, '');
const equivalente = (a, b) => a === b || a.length >= 6 && b.length >= 6 &&
  a.slice(0, -2) === b.slice(0, -2);

const COMUM = /^(?:a|o|as|os|de|da|do|das|dos|em|na|no|nas|nos|ao|aos|e|ou|com|por|para|que|se|um|uma|ha|faz|desde|ate|apos|durante|quando|quanto|historico|relato|episodio[s]?|paciente|localizada?|localizado|regiao|atual|cronica?|cronico|recente|teve|tem|causa|sim|nao|neg[ao]|nenhum[a]?|mesmo|isso|essa|esse|pela|pelo|ambos|entao)$/;
const chaves = t => tokensNumericos(t).filter(p => !COMUM.test(p) && !/^\d/.test(p)).map(canon);
const apoia = (fato, fonte) => {
  const f = chaves(fato), a = chaves(fonte);
  return f.length > 0 && f.every(p => a.some(q => equivalente(p, q)));
};
function medidasDitas(t) {
  return [...tokensNumericos(t).map(canon).join(' ').matchAll(/(\d+(?:\.\d+)?) (mg|mcg|g|ml|ui|gota|comprimido|dia|ano|semana|mes|hora|minuto|vez|episodio|grau)\b/g)]
    .map(m => m[1] + ' ' + m[2]);
}
const lado = t => [...new Set((normal(t).match(LADO) || []).map(canon))];
const alvoDe = t => {
  const alvo = t.split(/\b(?:junto com|enquanto|por causa de|durante)\b/)[0];
  const alvos = ALVOS.filter(([, , re]) => re.test(alvo));
  // Uma pergunta de alergia a remédio não é pergunta sobre uso de remédios.
  if (/\balerg\w*\b/.test(t)) return alvos.filter(([tipo]) => tipo === 'alergia');
  return alvos;
};
const aberta = q => /\b(?:onde|como|quanto|quantos|quantas|quais|qual|quando|por que|que dia|que horas|em que)\b/.test(plano(q)) ||
  /^(?:e )?(?:me |o que|consegue|conseguiu)/.test(plano(q));
const inicioNeg = /^(?:(?:que eu saiba|ate onde sei) )?(?:tambem )?(?:nao|nunca|nada|nenhum[a]?|nego|nem)\b/;
const inicioSim = /^(?:sim|isso mesmo|isso|tenho|tive|uso|tomo)\b/;
const partes = s => normal(s).split(/[,;.!?]|\bmas\b|\bporem\b|\be (?=(?:\w+ )?(?:tambem )?nao\b|(?:tenho|tive|sinto|uso|tomo|apresento)\b)/).map(t => t.trim()).filter(Boolean);
const negacaoDireta = t => !DUVIDA.test(t) && (inicioNeg.test(t) || /\b(?:nao|nunca|nem|sem|nega|nego)\b/.test(t)) &&
  !/\b(?:nao (?:medi|mediu|perguntei|lembro|so|consigo|consegue|para|parou|quer|quis|doi)|sem (?:melhora|alivio))\b/.test(t);
const partesNeg = s => partes(s).filter(negacaoDireta);
const afirmadas = s => partes(s).filter(t => !negacaoDireta(t) && !DUVIDA.test(t) && !/^(?:sim|isso|normal|esta normal|nada disso)$/.test(t));
function negativa(fato, resposta, q) {
  const r = plano(resposta);
  q = q.split(/\b(?:junto com|enquanto|por causa de|durante)\b/i)[0];
  if (DUVIDA.test(r) && !/^nao nao acredito/.test(r)) return false;
  const negadas = partesNeg(resposta);
  if (negadas.some(p => apoia(fato, p))) return true;
  const alvo = alvoDe(plano(q)).find(([, nome, re]) => (re.test(plano(fato)) || apoia(nome,fato)) && !/\b(?:quando|ao|durante)\b/.test(plano(fato)));
  if (!q || aberta(q) || !(apoia(fato,q) || alvo) || /\b(?:nao|sem)\b/.test(plano(q))) return false;
  if (/\b(?:seca|catarro|esforco)\b/.test(plano(q)) && !/\b(?:seca|catarro|esforco)\b/.test(plano(fato)) && !negadas.some(p => apoia(fato,p))) return false;
  if (afirmadas(resposta).some(p => apoia(fato, p))) return false;
  const alvos = alvoDe(plano(q));
  if (/\b(?:alergia a|alergia ao|alergia aos|alergia de)\b/.test(plano(q)) && nomes(q).length && !nomes(fato).length) return false;
  if (/\b(?:cirurgia|fratura|operou)\b.*\b(?:na|no|da|do)\b/.test(plano(q)) && !apoia(fato,q)) return false;
  const separou = alvos.some(([, , re]) => partes(resposta).some(p => re.test(p)));
  if (separou && alvos.length > 1) {
    if (negadas.some(p => chaves(fato).some(c => chaves(p).includes(c)))) return true;
    const restantes = alvos.filter(([, , re]) => !partes(resposta).some(p => re.test(p)));
    return inicioNeg.test(r) && restantes.length === 1 && (restantes[0][2].test(plano(fato)) || apoia(restantes[0][1],fato));
  }
  return inicioNeg.test(r) && !/^(?:nao (?:medi|mediu|sei|lembro|consigo|consegue|so|quer))\b/.test(r)
    || negadas.some(p => chaves(fato).some(c => chaves(p).includes(c)));
}
const afirmativa = (fato, r, q) => afirmadas(r).some(p => apoia(fato, p)) ||
  !aberta(q) && /^(?:sim|isso mesmo|isso|tenho|tive|uso|tomo)$/.test(plano(r)) && !/\b(?:ou|e)\b/.test(plano(q)) && apoia(fato, q);
const HÁBITO = /\b(?:fum\w*|tabag\w*|bebida alcoolica|alcool\w*|etili\w*|gravida|gravidez|gestante|gestacao|menstruacao atrasada)\b/;
const AGUDO = /\b(?:torc\w*|entors\w*|cai|caiu|queda|pancada|tombo)\b/;
const ATUAL = /\b(?:hoje|ontem|anteontem|agora|esta manha|esta madrugada|nesses dias)\b/;
const EVENTO = /\b(?:cirurg\w*|intern\w*|oper\w*|fratur\w*|quebr\w*)\b/;
const nomes = t => DRUGS.filter(d => palavras(t).includes(d));
const DOSE = /\b(?:mg|mcg|g|ml|ui|gota|comprimido)\b/;
const HORARIO = /\b(?:manha|tarde|noite|madrugada|almoco|jantar|jejum)\b/g;
// Cada medicamento recebe somente o texto até o próximo nome.
export function provaMedicamento(fato, fala) {
  const drogas = nomes(fato);
  const encontrados = [...fala.matchAll(new RegExp('\\b(?:' + DRUGS.join('|') + ')\\b', 'gi'))];
  if (encontrados.length < 2 || drogas.length !== 1) return fala;
  const i = encontrados.findIndex(m => normal(m[0]) === drogas[0]);
  if (i < 0) return '';
  const limites = encontrados.map((m,j) => {
    if (!j) return 0;
    const fimAnterior = encontrados[j-1].index + encontrados[j-1][0].length;
    const entre = fala.slice(fimAnterior,m.index);
    // O último separador normalmente inicia a oração do próximo nome.
    const separador = [...entre.matchAll(/[,;]|\be\b/gi)].at(-1);
    return separador ? fimAnterior + separador.index + separador[0].length : m.index;
  });
  return fala.slice(limites[i],limites[i+1]).replace(/[,; ]+$/,'').trim();
}
function literal(r) {
  return r.trim().replace(/[.;]+$/, '');
}
// Preserva o referente de uma fala pronominal, inclusive entre pedaços.
// Se o assunto é um parente, só uma indicação do paciente muda o referente.
function referentes(linhas, mae) {
  let outro = false;
  return linhas.map(l => {
    const t = plano(l);
    const filhoPaciente = mae && /\b(?:meu filho|minha filha|meu menino|minha menina|seu filho|sua filha)\b/.test(t) && !/\b(?:marido|irmao|irma|mae|pai|avo|tio|tia)\b/.test(t);
    if (PARENTE.test(t) && !filhoPaciente && !(mae && interrogacao(l) && /^mae /.test(t))) outro = true;
    else if (filhoPaciente || mae && /\b(?:o menino|a menina|a crianca|seu filho|sua filha|ele|ela)\b/.test(t) && (interrogacao(l) || /^(?:ele|ela) (?:tem|esta|sente|teve)\b/.test(t)) ||
      /\b(?:voce|o senhor|a senhora)\b/.test(t) && interrogacao(l) ||
      /^(?:eu |tenho\b|tomo\b|uso\b|sinto\b|tive\b|acordei\b)/.test(t) && !interrogacao(l)) outro = false;
    return outro;
  });
}

export function conferir(pedacos) {
  const fatos = [], descartes = [], avisos = [], vistos = new Set(), posicoes = new Map();
  const transcricao = pedacos.map(p => p.conversa).join('\n');
  const mae = /\b(?:sou (?:a )?mae|oi mae|bom dia mae)\b/.test(plano(transcricao));
  const falaDeOutro = /\bo que (?:esta )?acontecendo com (?:ela|ele)\b/.test(plano(transcricao));

  const acompanhante = mae || falaDeOutro || /\bsou (?:o |a )?(?:pai|responsavel|acompanhante)\b/.test(plano(transcricao));
  const global = falas(transcricao), outraPessoa = referentes(global, acompanhante);
  let offset = 0;
  for (const p of pedacos) {
    const linhas = falas(p.conversa), cobertas = new Set();
    const rejeitar = (linha, motivo) => descartes.push({ pedaco: p.id, linha, motivo });
    const aceitar = (tipo, valor, fato, i, origem, linha, indices = [i], provasExtras = []) => {
      const q = global[offset+i-1] && interrogacao(global[offset+i-1]) ? global[offset+i-1] : '';
      const r = linhas[i];
      const chave = [tipo, valor, chaves(fato).sort().join(' '), numeros(fato).join(' ')].join('|');
      if (vistos.has(chave)) { indices.forEach(n => cobertas.add(n)); return; }
      vistos.add(chave);
      indices.forEach(n => cobertas.add(n));
      const id = fatos.length + 1;
      posicoes.set(id, offset + i);
      fatos.push({ id, tipo, valor, fato, origem, pedaco: p.id, linha: i + 1, trecho: r, pergunta: q || null,
        provas: [...new Set([q, ...indices.map(n => linhas[n]), ...provasExtras].filter(Boolean))], confirmado_pelo_medico: false });
    };
    const saida = p.saida.replace(/<think>[\s\S]*?<\/think>/g, '');
    if (/<think>/i.test(saida)) { rejeitar(saida, 'Resposta do modelo incompleta.'); }
    for (const linha of (/<think>/i.test(saida) ? '' : saida).split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      if (normal(linha) === 'nada') continue;
      const [tipoCru, valorCru, fatoCru, trecho, ...resto] = linha.split('|').map(s => s.trim());
      let tipo = normal(tipoCru), valor = normal(valorCru || ''), fato = fatoCru;
      if (resto.length || !TIPOS.includes(tipo) || !['sim', 'nao'].includes(valor) || !fato || !trecho) { rejeitar(linha, 'Formato inválido.'); continue; }
      const candidatos = linhas.map((r, i) => ({ r, i })).filter(({ r, i }) =>
        contem(r, trecho) || (!interrogacao(r) && i > 0 && interrogacao(linhas[i-1]) &&
          contem(linhas[i-1] + ' ' + r, trecho) && !contem(linhas[i-1], trecho)));
      const exatos = candidatos.filter(({ r }) => plano(r) === plano(trecho));
      let respostas = (exatos.length ? exatos : candidatos).filter(({ r }) => !pergunta(r));
      if (!respostas.length) { rejeitar(linha, candidatos.length ? 'Prova é uma pergunta.' : 'Trecho não encontrado no pedaço.'); continue; }
      if (respostas.length > 1) {
        const comAlvo = respostas.filter(({r,i}) => valor === 'nao' ?
          negativa(fato,r,global[offset+i-1] || '') : apoia(fato,r) || afirmativa(fato,r,global[offset+i-1] || ''));
        if (comAlvo.length) respostas = comAlvo;
      }
      const { r, i } = respostas[0], q = global[offset+i-1] && interrogacao(global[offset+i-1]) ? global[offset+i-1] : '';
      const t = plano(r), cor = fonteCorrigida(r), antigo = !ATUAL.test(t) && (ANTIGO.test(t) || /\bja\b/.test(plano(q)) && EVENTO.test(plano(q + ' ' + t)));
      if (acompanhante && tipo !== 'familia' && (tipo !== 'sintoma' || /\beu (?:que|quem)\b/.test(t)) &&
        /\b(?:eu (?:que |quem )?|tenho|tomo|uso|sou alergic[oa]|me deu|fiquei com|meu sexo)\b/.test(t) && !/\b(?:dou|dei|dando|medi|ela tem|ele tem)\b/.test(t)) {
        rejeitar(linha, 'Relato do acompanhante.'); continue;
      }
      if (outraPessoa[offset+i] && tipo !== 'familia') { rejeitar(linha, 'Relato sobre outra pessoa.'); continue; }
      if (tipo === 'familia' && !outraPessoa[offset+i]) {
        if (/alerg/.test(plano(q)) && negativa(fato.replace(/^nenhuma /i, ''), r, q)) tipo = 'alergia', fato = 'alergias';
        else { rejeitar(linha, 'Parentesco sem prova.'); continue; }
      }
      const indices = [i], provasExtras = [];
      let contexto = '';
      const anterior = fatos.findLast(f => f.tipo === 'sintoma' && f.valor === 'sim' && posicoes.get(f.id) < offset+i && posicoes.get(f.id) >= offset+i-8);
      if (tipo === 'sintoma' && anterior && /\b(?:onde|qual|parte|regiao|local|desse lugar|deste lugar|quanto|lado)\b/.test(plano(q))) {
        contexto = anterior.provas.join(' '); provasExtras.push(...anterior.provas);
      }
      if (tipo === 'familia' && /^(?:ele|ela)\b/.test(plano(linhas[i+1] || '')) && outraPessoa[offset+i+1] && !pergunta(linhas[i+1])) {
        contexto = linhas[i+1]; indices.push(i+1);
      }
      // Uma resposta sobre o lado só complementa o assunto imediatamente vizinho.
      const vizinhos = global.slice(Math.max(0, offset+i-10), offset+i+4);
      const corLado = (tipo === 'sintoma' || AGUDO.test(t) && !antigo) && vizinhos.findLast((s, j) => {
        if (pergunta(s) || !lado(s).length || !/^(?:o |a |ou |ah |opa |isso |na verdade |foi no |foi na )/.test(plano(s))) return false;
        const entre = global.slice(Math.min(offset+i, Math.max(0, offset+i-10)+j), Math.max(offset+i, Math.max(0, offset+i-10)+j));
        return !entre.some(x => pergunta(x) && /\b(?:alerg|medic|remedio|doenca|idade|antes|familia)\w*\b/.test(plano(x))) &&
          (lado(s).length > 1 || /^ah |^opa |^na verdade /.test(plano(s)) || /\b(?:lado|qual dos dois|qual dos ouvidos)\b/.test(plano(vizinhos[j-1] || '')));
      });
      let ladoProva = cor;
      if (corLado) {
        const l = lado(corLado).at(-1);
        ladoProva = cor.replace(new RegExp(LADO.source, 'gi'), '') + ' ' + l;
        contexto += ' ' + l; provasExtras.push(corLado);
        if (lado(fato).length && (lado(fato).length > 1 || lado(r).length > 1)) fato = fato.replace(new RegExp(LADO.source + '(?:\\s+e\\s+' + LADO.source + ')?', 'gi'), l);
      }
      fato = corrigirFato(fato, r);
      if (['sintoma', 'doenca', 'passado'].includes(tipo)) {
        if (CRONICA.test(plano(fato)) && !EVENTO.test(plano(fato))) tipo = 'doenca';
        else if (tipo === 'passado' && valor === 'sim' && !antigo) {
          if (EVENTO.test(t) && !ATUAL.test(t) && !/\bja\b/.test(plano(q))) {
            fato = literal(r);
            avisos.push({pedaco:p.id,linha:i+1,trecho:r,motivo:'Confira quando ocorreu o evento.'});
          }
          tipo = 'sintoma'; fato = fato.replace(/^(?:histórico de|história de)\s+/i, '');
        } else if (tipo === 'doenca' && valor === 'sim' && !antigo && !CRONICA.test(t) && !/\b(?:doenca|cronica|cronico|comorbidade)\b/.test(t)) tipo = 'sintoma';
      }
      if (AGUDO.test(t) && !antigo && valor === 'sim') tipo = 'sintoma';
      if (tipo === 'sintoma' && nomes(r).length && /\b(?:tomei|tomou|tomando|uso|usa)\b/.test(t) &&
          /\b(?:remedio|medicamento|tomou|usando)\b/.test(plano(q))) {
        tipo = 'remedio'; fato = nomes(r).join(' e ');
      }
      if (tipo === 'sintoma' && valor === 'sim' && !saude(t) && !saude(plano(q)) && !AGUDO.test(t) &&
          /^(?:se puder|prefiro|posso|obrigad[oa])\b/.test(t)) { rejeitar(linha, 'Conversa sem queixa de saúde.'); continue; }
      const fonte = [q, ladoProva, contexto].join(' ');
      const foiNegado = negativa(fato, r, q);
      if (valor === 'sim' && (foiNegado || inicioNeg.test(t) && !afirmadas(r).length)  && !afirmativa(fato,r,q)) { rejeitar(linha, 'Afirmação contrariada pela resposta.'); continue; }
      if (valor === 'nao' && !foiNegado) {
        if (afirmativa(fato,r,q) || !NEG.test(t) && !inicioNeg.test(t) || CURTA.test(t)) { rejeitar(linha, 'Negativa contrariada ou sem resposta negativa.'); continue; }
        // Uma negativa incerta não pode virar ausência clínica.
        avisos.push({ pedaco:p.id, linha:i+1, trecho:r, motivo:'Confira a resposta negativa; trecho preservado.' });
        if (tipo === 'sintoma' && !CURTA.test(t) && !DUVIDA.test(t) && saude(t)) aceitar(tipo,'sim',literal(r),i,'regra',r);
        continue;
      }
      if (HÁBITO.test(plano(fato + ' ' + q)) && valor === 'nao' && !foiNegado) { rejeitar(linha, 'Hábito ou gravidez sem resposta clara.'); continue; }
      if (valor === 'sim' && HÁBITO.test(plano(fato + ' ' + q)) && (DUVIDA.test(t) || !afirmativa(fato,r,q))) {
        rejeitar(linha, 'Hábito ou gravidez sem resposta clara.'); continue;
      }
      const remedio = ['remedio','alergia'].includes(tipo) && valor === 'sim';
      if (tipo === 'remedio' && valor === 'sim' && !chaves(fato).some(c => !DOSE.test(c)) && /\b(?:quantas|quantos|qual)\b/.test(plano(q))) {
        const previo = fatos.findLast(f => f.tipo === 'remedio' && f.valor === 'sim' && posicoes.get(f.id) === offset+i-2);
        if (previo && !/\be\b/.test(plano(previo.fato)) && numeros(fato).every(n => numeros(r).includes(n))) {
          previo.fato += ' ' + literal(r).toLocaleLowerCase('pt-BR');
          previo.provas = [...new Set([...previo.provas,q,r])];
          cobertas.add(i); continue;
        }
      }
      const segmento = remedio ? provaMedicamento(fato, cor) : cor;
      if (remedio && nomes(fato).some(n => !nomes(segmento).includes(n)) && nomes(segmento).length) {
        rejeitar(linha, 'Nome do medicamento contraria a resposta.'); continue;
      }
      const num = numeros(fato), naFonte = numeros(segmento);
      const medidas = medidasDitas(segmento);
      if (tipo !== 'idade' && medidasDitas(fato).some(m => !medidas.includes(m) &&
          !(m.endsWith(' grau') && naFonte.includes(m.split(' ')[0]) && /febre|temperatura/.test(plano(q))) &&
          !(naFonte.includes(m.split(' ')[0]) && chaves(q).includes(m.split(' ')[1]) && !medidas.length && aberta(q) && !remedio))) {
        rejeitar(linha, 'Dose ou medida sem prova na resposta.');
        if (tipo === 'remedio' && nomes(fato).length === 1 && nomes(segmento).includes(nomes(fato)[0]) &&
            !medidas.some(m => DOSE.test(m)) && num.every(n => naFonte.includes(n))) {
          aceitar(tipo,valor,literal(segmento),i,'regra',r);
          avisos.push({pedaco:p.id,linha:i+1,trecho:r,motivo:'Confira a dose dita sem unidade.'});
        }
        continue;
      }
      if (num.some(n => !naFonte.includes(n) && !(tipo === 'sintoma' && n === '10' && /\/\s*10\b/.test(fato) && /\b(?:zero|0) (?:a|ate) (?:dez|10)\b/.test(plano(q)))) ||
          lado(fato).some(l => !lado(ladoProva + ' ' + contexto + ' ' + (valor === 'nao' ? q : '')).includes(l))) {
        rejeitar(linha, 'Número, dose, idade ou lado sem prova.'); continue;
      }
      if (remedio && tipo === 'remedio' && /\b(?:alergia|reacao alergica|sou alergic[oa]|e alergic[oa])\b/.test(plano(q + ' ' + r)) &&
          !/\b(?:tomo|usa|uso|tomando|tomei|tomou|dou|dei|dando)\b/.test(t)) { rejeitar(linha, 'Relato de alergia, sem uso declarado.'); continue; }
      if (remedio && tipo === 'alergia' && /\b(?:sem (?:reacao|alergia)|nao (?:deu|teve|tive) nada|nao (?:deu|teve|tive) (?:reacao|alergia))\b/.test(plano(segmento))) {
        rejeitar(linha, 'Reação alérgica negada na resposta.'); continue;
      }
      if (remedio && tipo === 'remedio' && /\b(?:parei|parou|suspendi|suspendeu|nao tomo|nao toma|deixei de tomar|deixou de tomar|vou tomar|pretendo tomar|ainda nao comecei)\b/.test(plano(segmento))) { rejeitar(linha, 'Medicamento suspenso ou negado.'); continue; }
      if (remedio && (normal(fato).match(HORARIO) || []).some(h => !(normal(segmento).match(HORARIO) || []).includes(h))) { rejeitar(linha, 'Horário de medicamento contraria a resposta.'); continue; }
      if (tipo === 'sexo') {
        const sexo = plano(fato).replace(/^sexo /, '');
        if (valor !== 'sim' || !['masculino','feminino'].includes(sexo) || !new RegExp('\\bsexo (?:e )?' + sexo + '\\b').test(t) && !(/\bsexo\b/.test(plano(q)) && t === sexo)) { rejeitar(linha, 'Sexo sem declaração explícita.'); continue; }
        fato = sexo.toUpperCase();
      } else if (tipo === 'idade') {
        if (valor !== 'sim' || num.length !== 1 || +num[0] > 130 || +num[0] < 0 ||
            !/\b(?:idade|quantos anos)\b/.test(plano(q)) && !/^(?:eu |ele |ela )?(?:tenho |tem )?\d+ anos\b/.test(tokensNumericos(r).join(' '))) {
          rejeitar(linha, 'Idade sem resposta clara.'); continue;
        }
        fato = num[0];
      } else if (valor === 'sim') {
        const medidaRespondida = tipo === 'sintoma' && num.length && num.every(n => naFonte.includes(n)) &&
          apoia(fato.replace(/graus?/gi,''), q);
        const apoio = medidaRespondida || apoia(fato, fonte) && (apoia(fato, cor + ' ' + contexto) || afirmativa(fato,r,q) ||
          !inicioNeg.test(t) && aberta(q) && chaves(fato).some(c => chaves(cor).some(k => equivalente(c,k))) ||
          antigo && /\b(?:tive|teve|fiz|fez|operou|ficou)\b/.test(t));
        const literalObrigatorio = AGUDO.test(t) || /\b(?:quase nao|nao consigo|nao consegui|talvez)\b/.test(t);
        const trocar = !apoio || DUVIDA.test(t) || respostas.length > 1 || literalObrigatorio ||
          /\b(?:eu|meu|minha|tenho|tive|sinto|estou|hipotese|suspeita|provavel)\b/.test(plano(fato));
        if (trocar) {
          // A paráfrase do modelo não entra quando o vínculo não é seguro.
          // Em respostas mistas preserve somente a oração afirmativa.
          const fragmento = inicioNeg.test(t) ? r.split(/[,;]|\bmas\b/i).filter(s => afirmadas(s).length).join(', ').trim() : (corrigido(r) !== r ? corrigido(r) : r);
          if (/^(?:sim|isso|claro|correto)$/.test(plano(fragmento)) && !apoia(fato,q)) {
            rejeitar(linha, 'Resposta afirma outro alvo.'); continue;
          }
          if (!fragmento || CURTA.test(plano(fragmento))) {
            rejeitar(linha, 'Resposta contrária ao fato.'); continue;
          }
          fato = literal(remedio ? provaMedicamento(fato, fragmento) : fragmento);
          if (AGUDO.test(t) && corLado && !lado(fato).length) fato += ' (lado ' + (lado(corLado).at(-1) === 'esquerda' ? 'esquerdo' : 'direito') + ')';
          avisos.push({ pedaco:p.id, linha:i+1, trecho:r, motivo:'Confira o trecho preservado. Fato sugerido: ' + fatoCru + '.', provas:[q,r,...provasExtras].filter(Boolean) });
        }
      }
      if (remedio && !nomes(fato).length && (tipo === 'remedio' || /remedio|medicamento/.test(plano(q)))) {
        const sugestoes = DRUGS.filter(d => palavras(fato).some(w => w.length >= 4 && (d.endsWith(w) || d.startsWith(w))));
        avisos.push({pedaco:p.id, linha:i+1, trecho:r, motivo:'Confira o nome do medicamento ouvido.' +
          (sugestoes.length ? ' Sugestão para conferência: ' + sugestoes.join(', ') + '.' : ' Sem nome semelhante no léxico local.')});
      }
      aceitar(tipo, valor, fato, i, 'modelo', linha, indices, provasExtras);
    }
    // Recupera negativas e respostas de idade omitidas pelo modelo.
    linhas.forEach((r, i) => {
      const q = global[offset+i-1];
      if (!q || !interrogacao(q) || pergunta(r) || outraPessoa[offset+i]) return;
      const t = plano(q);
      if (/\b(?:idade|quantos anos)\b/.test(t) && !cobertas.has(i)) {
        const ns = numeros(r);
        if (ns.length && /^(?:(?:ele|ela|eu) )?(?:tem |tenho )?\d+(?: anos\b|$)/.test(tokensNumericos(r).join(' ')) && +ns[0] <= 130) aceitar('idade','sim',ns[0],i,'regra',r);
      }
      if (/\b(?:zero|0) (?:a|ate) (?:dez|10)\b/.test(t) && !cobertas.has(i) && numeros(r).length ||
          !cobertas.has(i) && /\b(?:quantas vezes|quantos dias)\b/.test(t) && saude(t) && numeros(r).length && !DUVIDA.test(plano(r))) {
        const final = corrigido(r);
        const total = normal(final).match(/\b(?:foram|total de|sao) (.+)$/);
        const ns = numeros(total?.[1] || final);
        const quantidade = /\bquantas vezes\b/.test(t) && ns.length === 1;
        aceitar('sintoma','sim',quantidade ? ns[0] + ' vezes' : literal(final),i,'regra',r);
        if (!quantidade) avisos.push({pedaco:p.id,linha:i+1,trecho:r,motivo:'Confira o trecho preservado.'});
      }
      const duracao = medidasDitas(r).find(m => / (?:dia|semana|mes|hora|minuto)$/.test(m) && medidasDitas(q).includes(m));
      if (inicioSim.test(plano(r)) && duracao && /\b(?:atras|desde|ha)\b/.test(plano(r))) {
        const trecho = r.split(/[.!?]/).find(s => medidasDitas(s).includes(duracao));
        if (trecho) {
          aceitar('sintoma','sim',literal(trecho),i,'regra',r);
          avisos.push({pedaco:p.id,linha:i+1,trecho:r,motivo:'Confira o trecho preservado.'});
        }
      }
      if (!cobertas.has(i) && palavras(q).length === 1 && palavras(q)[0].length >= 5 &&
          palavras(r)[0] === palavras(q)[0] && !NEG.test(plano(r)) &&
          fatos.some(f => f.tipo === 'sintoma' && f.valor === 'sim' && posicoes.get(f.id) < offset+i && posicoes.get(f.id) >= offset+i-8)) {
        aceitar('sintoma','sim',literal(r),i,'regra',r);
        avisos.push({pedaco:p.id,linha:i+1,trecho:r,motivo:'Confira o trecho preservado.'});
      }
      if (aberta(q) || /\b(?:nao|sem|consegue|conseguiu|melhorou)\b/.test(t)) return;
      for (const [tipo, fato, re] of alvoDe(t)) {
        if (tipo === 'sintoma' && /\b(?:seca|catarro|esforco)\b/.test(t) && !apoia(fato,r) ||
            tipo === 'passado' && /\b(?:na|no|da|do) (?:coluna|barriga|braco|perna|cabeca|olho|coracao|pulmao|rim)\b/.test(t) ||
            tipo === 'alergia' && nomes(q).length) continue;
        if (negativa(fato,r,q) && !fatos.some(f => f.tipo === tipo && f.valor === 'nao' && f.pedaco === p.id && f.linha === i+1 && (re.test(plano(f.fato)) || apoia(fato,f.fato) || tipo === 'doenca' && fato === 'comorbidades'))) aceitar(tipo,'nao',fato,i,'regra',r);
      }
      if (inicioNeg.test(plano(r)) && !DUVIDA.test(plano(r))) {
        const positiva = r.split(/[,;]|\bmas\b/i).filter(s => afirmadas(s).length && saude(plano(s)) && !/\b(?:eu que|eu quem)\b/.test(plano(s)));
        for (const s of positiva) {
          if (fatos.some(f => f.pedaco === p.id && f.linha === i+1 && f.valor === 'sim')) break;
          if (/\b(?:saudavel|normal|nao sei|olhei|medi)\b/.test(plano(s))) continue;
          aceitar('sintoma','sim',literal(s),i,'regra',r);
          avisos.push({pedaco:p.id,linha:i+1,trecho:r,motivo:'Confira o trecho preservado.'});
        }
      }
    });
    // A primeira queixa deve sobreviver inclusive quando o modelo a omite.
    linhas.forEach((r,i) => {
      const q = global[offset+i-1] || '';
      if (fatos.some(f => f.tipo === 'sintoma' && f.valor === 'sim' && posicoes.get(f.id) <= offset+i) ||
          cobertas.has(i) || pergunta(r) || outraPessoa[offset+i] || /\b(?:dormiu bem|dormir bem|esta bem|estou bem|normalmente)\b/.test(plano(r)) && !/\b(?:dor|doi|febre|tosse|mal|incomod\w*)\b/.test(plano(r)) ||
          !global.slice(Math.max(0,offset+i-3),offset+i).some(s => /\b(?:o que|me conta|me conte|me explica|me fala|quem veio acompanhar)\b/.test(plano(s))) &&
          !(offset+i < 3 && /^(?:eu )?(?:estou com|sinto|senti|acordei com|torci|cai)\b/.test(plano(r))) ||
          !saude(plano(r)) && !AGUDO.test(plano(r)) && !/\b(?:sinto|senti|estou com|esta com|doi|incomoda|aconteceu|parece)\b/.test(plano(r))) return;
      const texto = literal(r);
      aceitar('sintoma','sim',texto,i,'regra',r);
      avisos.push({pedaco:p.id, linha:i+1, trecho:r, motivo:'Confira a queixa preservada.'});
    });
    linhas.forEach((r, i) => {
      if (!pergunta(r) && !cobertas.has(i) && (saude(plano(r)) || (i > 0 && interrogacao(linhas[i-1]) && (saude(plano(linhas[i-1])) || /idade|quantos anos|sexo/.test(plano(linhas[i-1])))))) {
        avisos.push({ pedaco: p.id, linha: i+1, trecho: r, motivo: 'Resposta de saúde sem fato aceito. Confira.' });
      }
    });
    offset += linhas.length;
  }
  const redundantes = new Set();
  for (const f of fatos) {
    if (f.tipo === 'remedio' && f.valor === 'sim' && nomes(f.fato).length === 1 &&
        fatos.some(g => g !== f && g.tipo === f.tipo && g.valor === f.valor && g.trecho === f.trecho &&
          nomes(g.fato).join(' ') === nomes(f.fato).join(' ') && numeros(g.fato).length > numeros(f.fato).length)) redundantes.add(f.id);
  }
  const ordem = new Map(pedacos.map((p, i) => [p.id, i]));
  const conflitos = new Set();
  for (const f of fatos) {
    const oposto = fatos.find(g => g.tipo === f.tipo && g.valor !== f.valor && (plano(g.fato) === plano(f.fato) || chaves(g.fato).join(' ') === chaves(f.fato).join(' ') && numeros(g.fato).join(' ') === numeros(f.fato).join(' ')));
    if (oposto) { conflitos.add(f.id); conflitos.add(oposto.id); }
  }
  for (const f of fatos.filter(f => conflitos.has(f.id))) {
    descartes.push({ pedaco: f.pedaco, linha: f.fato + ' | ' + f.trecho, motivo: 'Respostas contraditórias; confira.' });
    avisos.push({ pedaco: f.pedaco, linha: f.linha, trecho: f.trecho, motivo: 'Respostas contraditórias; confira.' });
  }
  return { fatos: fatos.filter(f => !conflitos.has(f.id) && !redundantes.has(f.id)).sort((a, b) => ordem.get(a.pedaco) - ordem.get(b.pedaco) || a.linha - b.linha), descartes, avisos, transcricao, mae, acompanhante, confirmado_pelo_medico: false };
}
