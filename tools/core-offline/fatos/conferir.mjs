import { DRUGS, THIRD_PARTY } from '../../../core/lexicon/pt-br.mjs';
import Roteiros from '../../../nexa-radar-roteiros.js';

export const normal = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const palavras = s => normal(s).match(/\d+(?:[,.]\d+)?|[a-z]+/g) || [];
const plano = s => palavras(s).join(' ');
const TIPOS = ['sintoma', 'doenca', 'passado', 'remedio', 'alergia', 'familia', 'idade', 'sexo'];
const NEG = /\b(?:nao|nunca|nem|nada|nega|nego|nenhum[a]?|sem)\b/;
const CURTA = /^(?:nao|nunca|nada|nenhum[a]?|nego)$/;
const DUVIDA = /\b(?:nao sei|talvez|acho que|nao lembro|nao tenho certeza|pode ser|nao acredito)\b/;
const PARENTE = new RegExp('\\b(?:' + THIRD_PARTY.filter(p => !/filh/.test(p)).join('|') + '|minha filha|minha prima|meu primo|meu filho|meu companheiro|minha companheira|minha mulher|meu esposo|meu neto|minha neta|minha sogra|meu sogro|minha cunhada|meu cunhado|(?:o|a) (?:marido|esposa|irmao|irma|avo|tio|tia)|(?:seu|sua) (?:mae|pai|marido|esposa|irmao|irma|avo|tio|tia|filho|filha)|familia(?:r|res)?|parentes?)\\b');
const CRONICA = /\b(?:rinite|asma|hipertens\w*|pressao alta|diabet\w*|osteoporose|epilepsia|crohn|hipotireoidismo|hipertireoidismo|bronquite|enxaqueca|doenca cronica)\b/;
const ANTIGO = /\b(?:ja (?:tive|teve|fiz|fez|operei|operou|fui|foi)|antig\w*|anterior\w*|no passado|quando tinha|na infancia|ha (?:\w+ ){0,4}(?:anos|meses|semanas)|faz (?:\w+ ){0,4}(?:anos|meses|semanas)|operei|operou|fui internad[oa]|foi internad[oa])\b/;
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
export const pergunta = t => /\?\s*$/.test(t) || /^(?:e |agora )?(?:me conte|me conta|me explica|me mostre|me diga|quantos anos|quantas vezes|qual a sua idade|onde exatamente|desde quando|voce (?:teve|tem|sentiu|sente|usa|toma|esta|consegue)|ja (?:teve|operou|passou)|(?:tem|teve|sentiu|percebeu) algum[a]?|(?:tem|teve|sentiu) (?:febre|calafrio|falta de ar|tosse|vomit\w*))\b/.test(normal(t));
const interrogacao = t => pergunta(t) && !/^(?:eu |posso |sera que |mae, posso|meu |minha )/.test(normal(t));

// Divida perguntas de respostas inclusive quando o Whisper as junta numa linha.
// Preserve decimais, correções e respostas compostas na mesma fala.
function falas(conversa) {
  return conversa.split(/\r?\n/).flatMap(linha => linha.match(/[^?]+\??/g) || []).map(t => t.trim()).filter(Boolean);
}
const NUM = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
export function numeros(t) {
  const p = palavras(t), result = [];
  for (let i = 0; i < p.length; i++) {
    if (/^\d/.test(p[i])) result.push(p[i].replace(',', '.'));
    else if (Object.hasOwn(NUM, p[i])) {
      let n = NUM[p[i]];
      while (p[i+1] === 'e' && Object.hasOwn(NUM, p[i+2]) && NUM[p[i+2]] < n && n >= 20) { n += NUM[p[i+2]]; i += 2; }
      result.push(String(n));
    }
  }
  return result;
}
// Pequena tolerância: uma palavra funcional abreviada, inserida ou retirada,
// ou uma letra repetida em palavra longa. Nunca se aproxima número ou negação.
const FILLER = /^(?:o|a|os|as|um|uma|e|bem|eu)$/;
function igual(a, b) {
  return a === b || (/^\d/.test(a) && a.replace(',', '.') === b.replace(',', '.')) || (/^(?:tomo|toma)$/.test(a) && /^(?:tomo|toma)$/.test(b)) || (a.length >= 5 && b.length >= 5 && !/^(?:nao|nunca|direit|esquerd)/.test(a) && a.replace(/(.)\1+/g, '$1') === b.replace(/(.)\1+/g, '$1'));
}
function contem(texto, trecho) {
  const a = palavras(texto), b = palavras(trecho);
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
const LADO = /\b(?:direit\w*|esquerd\w*)\b/g;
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
  ['dor', /^(?:dor\w*|doi|doendo|fisgada|dolor\w*|aperta)$/], ['vomito', /^vomit\w*$/],
  ['evacuacao', /^(?:evacu\w*|fezes|diarreia)$/], ['liquida', /^(?:liquid\w*|agua)$/],
  ['cirurgia', /^(?:cirurg\w*|oper\w*)$/], ['internacao', /^intern\w*$/], ['apendice', /^apendic\w*$/], ['fratura', /^(?:fratur\w*|quebr\w*)$/],
  ['doenca', /^(?:doenc\w*|comorbid\w*)$/], ['nasal', /^(?:nariz|nasal|coriza|escorr\w*)$/],
  ['inchaço', /^inch\w*$/], ['reacao', /^(?:reac\w*|alerg\w*)$/], ['piora', /^pior\w*$/],
  ['melhora', /^(?:melhor\w*|alivi\w*)$/], ['direita', /^direit[oa]s?$/], ['esquerda', /^esquerd[oa]s?$/],
  ['febre', /^(?:febr\w*|temperatura)$/], ['medicacao', /^(?:remedio\w*|medicamento\w*|medicac\w*)$/],
  ['mg', /^(?:mg|miligramas?)$/], ['mcg', /^(?:mcg|microgramas?)$/], ['g', /^(?:g|gramas?)$/], ['ml', /^(?:ml|mililitros?)$/],
  ['mae', /^mae$/], ['asma', /^(?:asma|asmatic[oa])$/], ['colica', /^colicas?$/],
  ['inicio', /^(?:comec\w*|aparec\w*|inicio)$/], ['fala', /^fal(?:a|o|ar|ando)$/],
  ['muito', /^(?:bastante|muito)$/], ['sono', /^(?:sono|dorm\w*)$/],
  ['movimento', /^(?:moviment\w*|endireit\w*)$/], ['dificuldade', /^(?:dific\w*)$/],
  ['parado', /^(?:parar|parad[oa])$/], ['espirro', /^espirr\w*$/],
  ['dormir', /^(?:dormir|dormindo)$/], ['intermitente', /^(?:intermitente|alivia)$/],
  ['problema', /^(?:problema\w*)$/], ['vez', /^(?:vez|vezes)$/], ['mes', /^(?:mes|meses)$/],
];
const canon = p => grupos.find(([, re]) => re.test(p))?.[0] || p.replace(/s$/, '');
const COMUM = /^(?:a|o|as|os|de|da|do|das|dos|em|na|no|nas|nos|ao|aos|e|ou|com|por|para|que|se|um|uma|ha|faz|desde|ate|apos|durante|quando|quanto|historico|relato|episodio[s]?|paciente|localizada?|localizado|regiao|atual|cronica?|cronico|recente|teve|tem|causa|sim|nao|neg[ao]|nenhum[a]?|mesmo|isso|essa|esse|pela|pelo|ambos|entao)$/;
const chaves = t => palavras(t).filter(p => !COMUM.test(p) && !Object.hasOwn(NUM, p) && !/^\d/.test(p)).map(canon);
const apoia = (fato, fonte) => {
  const f = chaves(fato), a = new Set(chaves(fonte));
  return f.length > 0 && f.every(p => a.has(p));
};
function medidasDitas(t) {
  const ps = palavras(t).map(canon).join(' ');
  return [...ps.matchAll(/(?:\d+(?:[,.]\d+)?|[a-z]+(?: e [a-z]+){0,2}) (mg|mcg|g|ml|ui|gota|comprimido|dia|ano|semana|mes|hora|minuto|vez|episodio)\b/g)].map(m => {
    const ns = numeros(m[0]); return ns.length ? ns.at(-1) + ' ' + m[1] : '';
  }).filter(Boolean);
}
const lado = t => [...new Set(normal(t).match(LADO) || [])].map(canon);
const alvoDe = t => ALVOS.filter(([, , re]) => re.test(t));
const fechada = (q, alvos) => {
  const t = plano(q).replace(/^e /, '');
  if (alvos.length !== 1 || /\b(?:ou|e|onde|como|quanto|quais|qual|quando|por que|nao|sem|consegue|conseguiu|melhorou)\b/.test(t)) return false;
  const [tipo, nome] = alvos[0];
  if (nome === 'comorbidades' && !/\b(?:algum[a]? (?:doenca|comorbidade|problema de saude)|doenca cronica|comorbidades)\b/.test(t)) return false;
  if (tipo === 'alergia' && /\b(?:alergia a|alergia ao|alergia aos|alergia de)\b/.test(t)) return false;
  if (tipo === 'passado' && /\b(?:na|no|de|da|do) (?:coluna|barriga|braco|perna|cabeca|olho|coracao|pulmao|rim)\b/.test(t)) return false;
  if (nome === 'tosse' && /\b(?:seca|catarro|sangue)\b/.test(t)) return false;
  return true;
};
const partesNeg = s => normal(s).split(/[,;.!?]|\bmas\b|\bporem\b|\be (?=\w+ (?:tambem )?nao\b|(?:nao|nunca|tenho|tive|sinto|uso|tomo|apresento)\b)/).filter(t => NEG.test(t) && !DUVIDA.test(t) && !/\b(?:nao (?:medi|mediu|perguntei|lembro|so|consigo|consegue|para|parou|quer|quis)|sem (?:melhora|alivio))\b/.test(t));
function negativa(fato, resposta, q) {
  const r = plano(resposta);
  if (DUVIDA.test(r)) return false;
  if (partesNeg(resposta).some(p => apoia(fato, p) && !/\b(?:nao (?:consigo|consegue|para|parou|quer|quis)|sem (?:melhora|alivio))\b/.test(p))) return true;
  const alvos = alvoDe(plano(q));
  return Boolean(q && fechada(q, alvos) && apoia(fato, q) &&
    (CURTA.test(r) || /^(?:nao|nada|nunca)[, .!]+(?:olhei|nao ouvi|nao vi|isso esta normal|nao tenho|nao tive)\b/.test(normal(resposta))));
}
// Preserva o referente de uma fala pronominal, inclusive entre pedaços.
// Se o assunto é um parente, só uma indicação do paciente muda o referente.
function referentes(linhas, mae) {
  let outro = false;
  return linhas.map(l => {
    const t = plano(l);
    const filhoPaciente = mae && /\b(?:meu filho|minha filha|meu menino|minha menina|seu filho|sua filha)\b/.test(t) && !/\b(?:marido|irmao|irma|mae|pai|avo|tio|tia)\b/.test(t);
    if (PARENTE.test(t) && !filhoPaciente) outro = true;
    else if (filhoPaciente || mae && /\b(?:o menino|a menina|a crianca|seu filho|sua filha)\b/.test(t) ||
      /\b(?:voce|o senhor|a senhora)\b/.test(t) && interrogacao(l) ||
      /^(?:eu |tenho\b|tomo\b|uso\b|sinto\b|tive\b|acordei\b)/.test(t) && !interrogacao(l)) outro = false;
    return outro;
  });
}

export function conferir(pedacos) {
  const fatos = [], descartes = [], avisos = [], vistos = new Set(), posicoes = new Map();
  const transcricao = pedacos.map(p => p.conversa).join('\n');
  const mae = /\bsou (?:a )?mae\b/.test(plano(transcricao));
  const acompanhante = mae || /\bsou (?:o |a )?(?:pai|responsavel|acompanhante)\b/.test(plano(transcricao));
  const global = falas(transcricao), outraPessoa = referentes(global, acompanhante);
  let offset = 0;
  for (const p of pedacos) {
    const linhas = falas(p.conversa), cobertas = new Set();
    const rejeitar = (linha, motivo) => descartes.push({ pedaco: p.id, linha, motivo });
    const aceitar = (tipo, valor, fato, i, origem, linha, indices = [i], provasExtras = []) => {
      const q = i > 0 && interrogacao(linhas[i-1]) ? linhas[i-1] : '';
      const r = linhas[i];
      const chave = [tipo, valor, chaves(fato).sort().join(' '), numeros(fato).join(' ')].join('|');
      if (vistos.has(chave)) { rejeitar(linha, 'Fato repetido.'); return; }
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
      const candidatos = linhas.map((r, i) => ({ r, i })).filter(({ r, i }) => contem(r, trecho) || (!interrogacao(r) && i > 0 && interrogacao(linhas[i-1]) && contem(linhas[i-1] + ' ' + r, trecho) && !contem(linhas[i-1], trecho)));
      const exatos = candidatos.filter(({ r }) => plano(r) === plano(trecho));
      const respostas = (exatos.length ? exatos : candidatos).filter(({ r }) => !pergunta(r));
      if (!respostas.length) { rejeitar(linha, candidatos.length ? 'Prova é uma pergunta.' : 'Trecho não encontrado no pedaço.'); continue; }
      const validas = respostas.filter(({ r, i }) => valor === 'sim' || negativa(fato, r, i > 0 && interrogacao(linhas[i-1]) ? linhas[i-1] : ''));
      if (validas.length !== 1) { rejeitar(linha, validas.length ? 'Prova ambígua.' : 'Negativa sem resposta inequívoca.'); continue; }
      const { r, i } = validas[0], q = i > 0 && interrogacao(linhas[i-1]) ? linhas[i-1] : '';
      const t = plano(r), antigo = (ANTIGO.test(t) || /\bja\b.*\b(?:alguma vez|cirurg\w*|intern\w*|oper\w*)\b/.test(plano(q))) && !/\b(?:hoje|agora|esta manha)\b/.test(t), cor = fonteCorrigida(r);
      if (acompanhante && ['doenca', 'remedio', 'alergia', 'idade', 'sexo'].includes(tipo) && /\b(?:eu (?:tenho|tive|tomo|uso|sofro|sou|fiquei)|tenho|tive|tomo|uso|sofro|sou alergic[oa]|me deu|fiquei com|meu sexo)\b/.test(t) && !/^mae,/.test(normal(r))) { rejeitar(linha, 'Relato em primeira pessoa com acompanhante; confirme de quem é.'); continue; }
      if (outraPessoa[offset+i] && tipo !== 'familia') { rejeitar(linha, 'Relato sobre outra pessoa.'); continue; }
      if (tipo === 'familia' && !outraPessoa[offset+i]) { rejeitar(linha, 'Parentesco sem prova.'); continue; }
      const indices = [i], provasExtras = [];
      if (['sintoma', 'doenca', 'passado'].includes(tipo)) {
        if (CRONICA.test(plano(fato)) && !/\b(?:cirurg\w*|intern\w*)\b/.test(plano(fato))) tipo = 'doenca';
        else if (tipo === 'passado' && !antigo && valor === 'sim') {
          const atual = global.slice(Math.max(0, offset+i-12), offset+i+1).findLast(s => /\b(?:hoje|ontem|agora|nesses dias|esta manha|esta madrugada)\b/.test(plano(s)) && !pergunta(s));
          if (saude(t) && atual && !/\b(?:cirurg\w*|intern\w*|oper\w*|fratur\w*)\b/.test(plano(fato))) { tipo = 'sintoma'; provasExtras.push(atual); }
          else { rejeitar(linha, 'Antecedente sem indicação de episódio antigo.'); continue; }
          fato = fato.replace(/^(?:histórico de|história de)\s+/i, '');
        }
      }
      fato = corrigirFato(fato, r);
      if (/\b(?:eu|me|mim|meu|minha|meus|minhas|tenho|tive|sinto|senti|estou|acordei|acho|suspeita|hipotese|provavel|possivel)\b/.test(plano(fato))) { rejeitar(linha, 'Fato em primeira pessoa ou hipótese.'); continue; }
      let contexto = '';
      if (tipo === 'familia' && /^(?:ele|ela)\b/.test(plano(linhas[i+1] || '')) && outraPessoa[offset+i+1] && !pergunta(linhas[i+1])) {
        contexto = linhas[i+1]; indices.push(i+1);
      }
      if (tipo === 'sintoma' && /\b(?:onde|qual|parte|regiao|local|desse lugar|deste lugar)\b/.test(plano(q))) {
        const anterior = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim' && posicoes.get(f.id) < offset+i && posicoes.get(f.id) >= offset+i-8)
          .sort((a, b) => posicoes.get(b.id) - posicoes.get(a.id))[0];
        if (anterior) { contexto = anterior.provas.join(' '); provasExtras.push(...anterior.provas); }
      }
      const seguinte = linhas[i+1] || '';
      let ladoProva = cor;
      if (tipo === 'sintoma' && /\b(?:lado|ouvido|braco|perna)\b/.test(t) && !pergunta(seguinte) && !outraPessoa[offset+i+1] &&
          /^(?:ah |opa |isso |na verdade )?(?:e o |e a |foi no |foi na )/.test(plano(seguinte)) && lado(seguinte).length === 1) {
        ladoProva = cor.replace(new RegExp(LADO.source, 'gi'), '') + ' ' + seguinte;
        contexto += ' ' + seguinte; indices.push(i+1);
      }
      const fonte = [q, ladoProva, contexto].join(' ');
      // Sem certeza sobre a resposta, não use as palavras da pergunta como confirmação.
      const afirmacao = chaves(fato).some(c => chaves(cor).includes(c));
      if (valor === 'sim' && /^sim[.!]?$/.test(normal(r)) && !fechada(q, alvoDe(plano(q)))) { rejeitar(linha, 'Resposta afirmativa sem alvo único.'); continue; }
      if (valor === 'sim' && !['idade', 'sexo'].includes(tipo) && !afirmacao && !/^sim[.!]?$/.test(normal(r)) && !numeros(cor).length) { rejeitar(linha, 'Resposta não confirma o fato.'); continue; }
      const num = numeros(fato), naFonte = numeros(corrigido(r));
      const medidas = medidasDitas(cor);
      if (tipo !== 'idade' && medidasDitas(fato).some(m => !medidas.includes(m) && !(!medidas.length && num.length === 1 && naFonte.includes(num[0]) && /\b(?:quantos|quantas|qual)\b/.test(plano(q)) && chaves(q).includes(m.split(' ')[1])))) { rejeitar(linha, 'Dose ou medida sem prova na resposta.'); continue; }
      if (num.some(n => !naFonte.includes(n) && !(tipo === 'sintoma' && n === '10' && /\/\s*10\b/.test(fato) && /\b(?:zero|0) (?:a|ate) (?:dez|10)\b/.test(plano(q)))) || lado(fato).some(l => !lado(ladoProva + ' ' + (valor === 'nao' ? q : '')).includes(l))) { rejeitar(linha, 'Número, dose, idade ou lado sem prova.'); continue; }
      if (valor === 'sim' && (negativa(fato, r, q) || CURTA.test(t) || DUVIDA.test(t) || /^(?:nao|nunca|nada|nenhum[a]?)\b/.test(t) && !/\b(?:mas|porem)\b/.test(t))) { rejeitar(linha, 'Afirmação contrariada ou incerta na resposta.'); continue; }
      if (tipo === 'doenca' && valor === 'sim' && !CRONICA.test(plano(fato)) && !/\b(?:cronica|cronico|comorbidade|regularmente|ha anos|desde pequeno|desde pequena|acompanhamento)\b/.test(plano(fonte))) { rejeitar(linha, 'Comorbidade sem indicação de doença crônica.'); continue; }
      if (['remedio', 'alergia'].includes(tipo) && valor === 'sim' && DRUGS.filter(d => palavras(r).includes(d)).length > 1) { rejeitar(linha, 'Mais de um medicamento na prova; confira a associação.'); continue; }
      if (tipo === 'sintoma' && /\b(?:hipotese|diagnostico|suspeita|provavel)\b/.test(t)) { rejeitar(linha, 'Hipótese clínica não é sintoma.'); continue; }
      if (tipo === 'remedio' && valor === 'sim' && !/\b(?:uso|usa|usando|tomo|toma|tomando|tomei|tomou|dando|dou|deu)\b/.test(t) && !/\b(?:usa|usando|toma|tomando|medicamento|remedio)\b/.test(plano(q))) { rejeitar(linha, 'Uso de medicamento sem prova.'); continue; }
      if (tipo === 'remedio' && valor === 'sim' && /\b(?:parei|parou|suspendi|suspendeu|nao tomo|nao toma|deixei de tomar|deixou de tomar)\b/.test(t)) { rejeitar(linha, 'Medicamento suspenso ou negado.'); continue; }
      if (tipo === 'sexo') {
        const sexo = plano(fato).replace(/^sexo /, '');
        if (valor !== 'sim' || !['masculino', 'feminino'].includes(sexo) || !new RegExp('\\bsexo (?:e )?' + sexo + '\\b').test(t) && !(/\bsexo\b/.test(plano(q)) && t === sexo)) { rejeitar(linha, 'Sexo sem declaração explícita.'); continue; }
        fato = sexo.toUpperCase();
      } else if (tipo === 'idade') {
        const idadeDita = /^(?:eu )?(?:(?:ele|ela) )?(?:tenho |tem )?(?:\d+|[a-z]+(?: e [a-z]+)*) anos\b/.test(t);
        if (valor !== 'sim' || !idadeDita && (!/\b(?:idade|quantos anos)\b/.test(plano(q)) || !/^(?:\d+|[a-z]+(?: e [a-z]+)*)(?: anos)?(?:[.!?,]|$)/i.test(normal(r))) || num.length !== 1 || +num[0] < 0 || +num[0] > 130) { rejeitar(linha, 'Idade sem resposta clara.'); continue; }
        fato = num[0];
      } else if (!saude(plano(fato + ' ' + fonte)) || !apoia(fato, fonte)) { rejeitar(linha, 'Conteúdo sem apoio nas palavras da conversa.'); continue; }
      if (valor === 'sim' && !saude(t) && !q && !['idade', 'sexo'].includes(tipo)) { rejeitar(linha, 'Resposta sem conteúdo de saúde.'); continue; }
      if (valor === 'nao' && !negativa(fato, r, q)) { rejeitar(linha, 'Negativa sem prova.'); continue; }
      aceitar(tipo, valor, fato, i, 'modelo', linha, indices, provasExtras);
    }
    // Somente negativas explícitas e fechadas; respostas mistas exigem que
    // cada alvo seja negado na própria oração.
    linhas.forEach((r, i) => {
      if (i === 0 || !interrogacao(linhas[i-1]) || pergunta(r) || outraPessoa[offset+i]) return;
      const q = linhas[i-1], t = plano(q), alvos = alvoDe(t);
      if (!alvos.length || /\b(?:nao|sem|consegue|conseguiu|esta melhor|melhorou)\b/.test(t) || /\b(?:onde|como|quanto|quais|qual|quando|por que|pergunta)\b/.test(t)) return;
      const unica = fechada(q, alvos);
      for (const [tipo, fato, re] of alvos) {
        const negado = unica && CURTA.test(plano(r)) || partesNeg(r).some(s => re.test(s) && apoia(fato, s));
        if (negado && !DUVIDA.test(plano(r))) {
          if (!fatos.some(f => f.tipo === tipo && f.valor === 'nao' && f.pedaco === p.id && f.linha === i+1 && (re.test(plano(f.fato)) || tipo === 'doenca' && fato === 'comorbidades'))) aceitar(tipo, 'nao', fato, i, 'regra', r);
        } else if (NEG.test(plano(r)) && !cobertas.has(i)) avisos.push({ pedaco: p.id, linha: i+1, trecho: r, motivo: 'Resposta negativa ou mista: confira a pergunta.' });
      }
    });
    linhas.forEach((r, i) => {
      if (!pergunta(r) && !cobertas.has(i) && (saude(plano(r)) || (i > 0 && interrogacao(linhas[i-1]) && (saude(plano(linhas[i-1])) || /idade|quantos anos|sexo/.test(plano(linhas[i-1])))))) {
        avisos.push({ pedaco: p.id, linha: i+1, trecho: r, motivo: 'Resposta de saúde sem fato aceito. Confira.' });
      }
    });
    offset += linhas.length;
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
  return { fatos: fatos.filter(f => !conflitos.has(f.id)).sort((a, b) => ordem.get(a.pedaco) - ordem.get(b.pedaco) || a.linha - b.linha), descartes, avisos, transcricao, mae, acompanhante, confirmado_pelo_medico: false };
}
