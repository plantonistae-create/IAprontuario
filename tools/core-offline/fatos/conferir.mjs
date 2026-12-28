import { DRUGS, THIRD_PARTY } from '../../../core/lexicon/pt-br.mjs';
import Roteiros from '../../../nexa-radar-roteiros.js';
import { normal, palavras, numeros, tokensNumericos } from '../../core-texto-local/numeros.mjs';
export { normal, numeros };

const plano = s => palavras(s).join(' ');
const literal = s => s.trim().replace(/[.;]+$/, '').replace(/^(?:bom dia|boa tarde|boa noite|oi)(?:[,.! ]+|$)/i, '').replace(/^doutor[,. ]+/i, '');
const TIPOS = ['sintoma', 'doenca', 'passado', 'remedio', 'alergia', 'familia', 'idade', 'sexo', 'habito'];
const DUVIDA = /\b(?:nao sei|talvez|acho que|nao lembro|nao tenho certeza|pode ser|nao ouvi|nao percebi|nao acredito)\b/;
const LADO = /\b(?:direit[oa]s?|esquerd[oa]s?)\b/g;
const PARENTE = new RegExp('\\b(?:' + THIRD_PARTY.join('|') + '|meu namorado|minha namorada|familia|irmao dela|irma dela|sua mae|seu pai)\\b');
export const pergunta = t => /\?/.test(t) || /^(?:e )?(?:me conte|me conta|me explica|me fala|quantos anos|qual a sua idade|voce (?:teve|tem|sentiu|sente|usa|toma)|ja (?:operou|passou)|(?:tem|teve|sentiu|percebeu) algum[a]?|(?:tem|teve|sentiu) (?:febre|calafrio|falta de ar|tosse|vomit\w*))\b/.test(normal(t));
export const linhasDaConsulta = t => t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
// Quando o reconhecimento juntou uma pergunta e resposta curta, a numeração
// enviada ao modelo e a conferência usam a mesma divisão.
export const linhasNumeradas = t => linhasDaConsulta(t).flatMap(l =>
  l.split(/(?<=\?)\s+(?=(?:sim|n[aã]o|nunca|nenhum[a]?|nem isso|tamb[eé]m n[aã]o)\b)/i));
const ALVOS = [
  ['sintoma', 'febre', /\bfebr\w*\b/], ['sintoma', 'calafrios', /\bcalafrio[s]?\b/],
  ['sintoma', 'vômitos', /\bvomit\w*\b/], ['sintoma', 'diarreia', /\bdiarreia\b/],
  ['sintoma', 'tosse', /\btoss\w*\b/], ['sintoma', 'falta de ar', /\b(?:falta de ar|dispneia)\b/],
  ['sintoma', 'sangue nas fezes', /\bsangue\b.*\b(?:fezes|coco|papel|vaso)\b/],
  ['sintoma', 'sangue na urina', /\bsangue\b.*\b(?:urina|xixi)\b/],
  ['sintoma', 'dor no peito', /\b(?:dor (?:no|do) peito|dor toracica)\b/],
  ['sintoma', 'dor de cabeça', /\b(?:dor de cabeca|cefaleia)\b/],
  ['sintoma', 'tontura', /\b(?:tont\w*|vertigem)\b/], ['sintoma', 'dor abdominal', /\b(?:dor (?:na|de) barriga|dor abdominal)\b/],
  ['sintoma', 'enjoo', /\b(?:enjoo|nausea)\b/], ['sintoma', 'zumbido', /\bzumbido\b/],
  ['sintoma', 'formigamento', /\bformig\w*\b/], ['sintoma', 'fraqueza', /\bfraqueza\b/],
  ['sintoma', 'dor nas costas', Roteiros.BANCO.dorcostas[3].ask],
  ['sintoma', 'corrimento', /\bcorrimento\b/], ['passado', 'tabagismo', Roteiros.BANCO.fuma[3].ask], ['sintoma', 'gravidez', /\b(?:gravida|gravidez|gestante)\b/], ['sintoma', 'manchas na pele', Roteiros.BANCO.manchas[3].ask],
  ['sintoma', 'alteração da visão', /\balterac\w* (?:na|da) visao\b/],
  ['sintoma', 'secreção no ouvido', /\b(?:liquido|secrecao|pus)\b.*\bouvido\b/],
  ['doenca', 'comorbidades', /\b(?:comorbidade[s]?|doenca[s]?|problema[s]? de saude)\b/],
  ['passado', 'cirurgias', /\b(?:cirurg\w*|operou|operei)\b/], ['passado', 'internações', /\bintern\w*\b/],
  ['alergia', 'alergias', /\balerg\w*\b/], ['remedio', 'medicações', /\b(?:remedio[s]?|medicamento[s]?|medicac\w*)\b/],
  ...['dorcorpo', 'desmaio', 'chiado', 'convulsao', 'palpita', 'ardencia', 'rouco'].map(id => {
    const [nome, , , regra] = Roteiros.BANCO[id];
    return ['sintoma', nome.toLocaleLowerCase('pt-BR'), regra.ask];
  }),
  ['doenca', 'hipertensão arterial', /\bpressao(?: alta)?\b/],
  ['sintoma', 'inchaço', /\b(?:inch\w*|enchou|edema)\b/],
  ['sintoma', 'frequência urinária aumentada', /\b(?:frequencia urinaria|mais vezes ao banheiro|toda hora)\b/],
  ['sintoma', 'dor ao engolir', /\b(?:engol\w*|odinofagia|deglut\w*)\b/],
  ['sintoma', 'incômodo com a luz', /\b(?:luz|fotofobia)\b/],
  ['sintoma', 'coriza', /\b(?:nariz escorr\w*|coriza)\b/],
  ['sintoma', 'batida na cabeça', /\b(?:bat[ei]\w* (?:a |na )?cabeca|batida na cabeca|trauma craniano)\b/],
  ['sintoma', 'caroço no pescoço', /\b(?:caroco|nodulo|linfonodo)\b.*\bpescoco\b/],
  ['sintoma', 'rigidez no pescoço', /\brigidez (?:no|do) pescoco\b/],
  ['sintoma', 'sudorese', /\b(?:sou?ou|suei|suor|sudorese)\b/],
  ['doenca', 'colesterol alto', /\b(?:colesterol|dislipidemia)\b/],
  ['passado', 'histórico de sintomas', /\b(?:ja teve isso antes|historico de sintomas)\b/],
  ...['asma', 'rinite', 'diabetes', 'hipertensão'].map(t => ['doenca', t, new RegExp('\\b' + normal(t) + '\\w*\\b')]),
];
const grupos = [
  ['tabagismo', /^(?:fum[ao]|fumante|tabag\w*)$/], ['gravidez', /^(?:gravida|gravidez|gestante|gestacao)$/], ['ardencia', /^ard\w*$/], ['urina', /^(?:urin\w*|xixi)$/], ['dor', /^(?:dor\w*|doi|doendo|fisgada|dolor\w*|aperta)$/], ['vomito', /^vomit\w*$/],
  ['evacuacao', /^(?:evacu\w*|fezes)$/], ['liquida', /^(?:liquid\w*|agua)$/],
  ['cirurgia', /^(?:cirurg\w*|oper\w*)$/], ['internacao', /^intern\w*$/], ['apendice', /^apendic\w*$/], ['fratura', /^(?:fratur\w*|quebr\w*)$/],
  ['doenca', /^(?:doenc\w*|comorbid\w*)$/], ['nasal', /^(?:nariz|nasal)$/],
  ['inchaço', /^inch\w*$/], ['reacao', /^(?:reac\w*|alerg\w*)$/], ['piora', /^pior\w*$/], ['latejar', /^latej\w*$/], ['torcao', /^torc\w*$/], ['incomodar', /^incomod\w*$/], ['aperto', /^apert\w*$/],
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

const COMUM = /^(?:atrás|atras|umas|uns|a|o|as|os|de|da|do|das|dos|em|na|no|nas|nos|ao|aos|e|ou|com|por|para|que|se|um|uma|ha|faz|desde|ate|apos|durante|quando|quanto|historico|relato|episodio[s]?|paciente|localizada?|localizado|regiao|atual|cronica?|cronico|recente|teve|tem|causa|esta|estou|meu|minha|eu|sinto|tenho|doutor|doutora|sim|nao|neg[ao]|nenhum[a]?|mesmo|isso|essa|esse|pela|pelo|ambos|entao)$/;
const chaves = t => tokensNumericos(t
  .replace(/n[aã]o quer comer nada/gi,'perda de apetite')
  .replace(/garganta est[aá] me matando/gi,'garganta dolorosa')
  .replace(/come[cç]ou faz/gi,'desde')
  .replace(/come[cç]ou (.*) atr[aá]s/gi,'desde $1')).filter(p => !COMUM.test(p) && !/^\d/.test(p)).map(canon);
const apoia = (fato, fonte) => {
  const f = chaves(fato), a = chaves(fonte);
  return f.length > 0 && f.every(p => a.includes(p));
};
function medidasDitas(t) {
  return [...tokensNumericos(t).map(canon).join(' ').matchAll(/(\d+(?:\.\d+)?) (mg|mcg|g|ml|ui|gota|comprimido|dia|ano|semana|mes|hora|minuto|vez|episodio|grau)\b/g)]
    .map(m => m[1] + ' ' + m[2]);
}
const lado = t => [...new Set((normal(t).match(LADO) || []).map(canon))];
const habito = /\b(?:fum\w*|tabag\w*|alcool\w*|bebida alcoolica|etili\w*)\b/;
const cronica = /\b(?:asma|rinite|diabet\w*|hipertens\w*|pressao alta|colesterol|enxaqueca|hipotireoidismo|epilepsia|doenca cronica)\b/;
const passado = /\b(?:cirurg\w*|operou|operei|intern\w*|cesar\w*|tirei a vesicula|(?:fratur\w*|quebr\w*) .*anos|ja .*antes)\b/;
const idadeDita = r => /^(?:(?:eu |ele |ela )?(?:tenho |tem ))?\d+(?: anos)?$/.test(tokensNumericos(r).join(' ')) && +numeros(r)[0] <= 130;
const atual = /\b(?:hoje|ontem|anteontem|agora|recentemente)\b/;
const remedio = /\b(?:remedio\w*|medicament\w*|medicac\w*|toma\w*|usa\w*|bombinha)\b/;
const suspenso = /\b(?:parei|parou|suspendi|suspendeu|nao tomo|nao toma|deixei de tomar|tomava|ainda nao comecei|vou tomar)\b/;
const aberta = q => /\b(?:onde|como|quanto|quantos|quantas|quais|qual|quando|o que|me conta|me fala|me conte)\b/.test(plano(q));
const nao = /^(?:(?:que eu saiba|ate onde sei|tambem) )?(?:nao|nunca|nada|nenhum[a]?|nego|nem)\b/;
const sim = /^(?:sim|isso|tenho|tive|senti|uso|tomo|esta|estou|consegui|fiquei|ficou)\b/;
const clausulas = r => r.split(/(?<!\d),|,(?!\d)|;|\.(?!\d)|\bmas\b|\bp[oó]rem\b|\be (?=(?:n[aã]o|nunca|nem)\b|[\p{L} ]{1,30} (?:sim|n[aã]o)\b)/iu).map(literal).filter(Boolean);
const negada = t => /\b(?:nao|nunca|nem|sem|nega|nego)\b/.test(plano(t)) &&
  !/\b(?:nao (?:quer|consigo|consegue|passou|o passou|so)|quase nao|sem (?:melhora|alivio))\b/.test(plano(t));
const alvos = q => {
  const t = plano(q).split(/\b(?:junto com|enquanto|por causa de|durante)\b/)[0];
  const todos = ALVOS.filter(([, , re]) => re.test(t));
  if (/alerg/.test(t)) return todos.filter(([tipo]) => tipo === 'alergia');
  if (/\b(?:cirurgia|operou|internada|internado)\b/.test(t)) return todos.filter(([tipo]) => tipo === 'passado');
  return todos;
};
const alvoFato = f => ALVOS.find(([, , re]) => re.test(plano(f)));
function tipoDe(tipo, fato, q, r) {
  const t = plano(q), texto = plano(r);
  if (PARENTE.test(t)) return 'familia';
  if (/alerg/.test(t)) return 'alergia';
  if (habito.test(t + ' ' + plano(fato))) return 'passado';
  if (passado.test(t) || /\bja\b.*\bantes\b/.test(t) || passado.test(texto) && !atual.test(texto)) return 'passado';
  if (/\b(?:doenca\w*|comorbidade\w*|problema de saude)\b/.test(t) || cronica.test(plano(fato))) return 'doenca';
  if (remedio.test(t) && !/\b(?:gravida|gravidez)\b/.test(t)) return 'remedio';
  if (/\b(?:idade|quantos anos)\b/.test(t)) return 'idade';
  if (/\bsexo\b/.test(t)) return 'sexo';
  if (tipo === 'doenca' && !cronica.test(plano(fato)) && !/\b(?:doenca|cronica|cronico)\b/.test(texto)) return 'sintoma';
  if (tipo === 'passado' && (atual.test(texto + ' ' + t) || !passado.test(plano(fato)) && !/\b(?:historico|antecedente|antes|anos|meses)\b/.test(plano(fato)))) return 'sintoma';
  return tipo === 'habito' ? 'passado' : tipo;
}

// O alvo mencionado na própria resposta tem prioridade sobre o "sim"/"não" inicial.
function polaridade(fato, q, r) {
  const t = plano(r);
  if (DUVIDA.test(t)) return null;
  const alvo = alvoFato(fato), naPergunta = alvos(q);
  if (ALVOS.filter(([, , re]) => re.test(plano(fato))).length > 1 && /\b(?:e|ou)\b/.test(plano(fato))) return null;
  const vinculo = p => apoia(fato, p) || alvo && alvo[2].test(plano(p)) &&
    !/\b(?:sono|piora|melhora|repouso|intensa|forte|frio|lado|desde|com)\b/.test(plano(fato));
  const mencoes = clausulas(r).filter(vinculo);
  if (mencoes.length) {
    const valores = new Set(mencoes.map(p => negada(p) ? 'nao' : 'sim'));
    return valores.size === 1 ? {valor: [...valores][0], texto: mencoes.join(', ')} : null;
  }
  const perguntaAlvo = q.split(/\b(?:junto com|enquanto|por causa de|durante)\b/i)[0];
  const perguntado = q && (apoia(fato, perguntaAlvo) || alvo && naPergunta.includes(alvo));
  if (!perguntado || /\b(?:nao|sem)\b/.test(plano(q)) || aberta(q) ||
      /\b(?:seca|catarro|esforco)\b/.test(plano(q)) && !apoia(fato,q)) return null;
  const curta = /^(?:(?:tambem|que eu saiba) )?(?:nao|nunca|nenhum[a]?|nada|nem isso|nada disso|nenhum dos dois|nenhuma das duas)(?: (?:nada disso|nenhum[a]?|fiz|o bati|esta normal|tenho|tem))?$/;
  if (curta.test(t) || nao.test(t) && /^[^,;]*[,;]/.test(r) && !naPergunta.some(([, , re]) => re.test(t))) return {valor:'nao', texto:r};
  const outrosAlvos = ALVOS.some(a => !naPergunta.includes(a) && a[2].test(t));
  if (naPergunta.length <= 1 && !outrosAlvos && !/\b(?:normal|esta bem|estou bem)\b/.test(t) && !/\bou\b/.test(plano(q)) && (sim.test(t) || /^(?:nossa|toda hora|bastante|pouco|incomoda)\b/.test(t))) return {valor:'sim', texto:r};
  return null;
}

// Variantes realmente ouvidas ficam no texto. O léxico só sugere uma revisão.
const ouvidos = new Map([['enala prio','enalapril'], ['sim vastatina','sinvastatina'], ['vastatina','sinvastatina'], ['pirona','dipirona'], ['sufa','sulfa']]);
const drogas = [...DRUGS, 'levotiroxina', 'naratriptana', 'sumatriptana', 'bromoprida', 'dimenidrinato', 'escopolamina', 'hidrocortisona', 'prometazina', 'adrenalina', 'ceftriaxona', 'sulfametoxazol', 'trimetoprima', 'sulfa', 'vitamina d'];
const nomes = texto => [...new Set([...drogas, ...ouvidos.keys()])].filter(n => new RegExp('\\b' + n + '\\b').test(normal(texto)));

function sugestaoNome(texto) {
  const candidatos = palavras(texto).filter(p => p.length >= 5);
  const distancia = (a,b) => {
    let linha = Array.from({length:b.length+1}, (_,i) => i);
    for (const letra of a) {
      const nova = [linha[0]+1];
      for (let j=0; j<b.length; j++) nova.push(Math.min(nova[j]+1, linha[j+1]+1, linha[j]+(letra === b[j] ? 0 : 1)));
      linha = nova;
    }
    return linha.at(-1);
  };
  return drogas.filter(d => candidatos.some(c => distancia(c,d) <= (d.length >= 8 ? 2 : 1))).slice(0,3);
}
function medicamentosDitos(r) {
  const encontrados = [...normal(r).matchAll(new RegExp('\\b(?:' + [...drogas,...ouvidos.keys()].sort((a,b) => b.length-a.length).join('|') + ')\\b','g'))];
  const inicios = encontrados.map((m,i) => {
    const anterior = i ? encontrados[i-1].index+encontrados[i-1][0].length : 0;
    const antes = r.slice(anterior,m.index);
    const separador = [...antes.matchAll(/(?<!\d),|,(?!\d)|;|\. |\s+e\s+/gi)].at(-1);
    return separador ? anterior+separador.index+separador[0].length : i ? m.index : 0;
  });
  return encontrados.map((m,i) => ({nome:m[0], texto:r.slice(inicios[i],inicios[i+1]).replace(/[,; ]*\be\s*$/i,'').trim()}));
}
function segmentoMedicamento(fato,r) {
  const ditos = medicamentosDitos(r);
  const nome = nomes(fato).sort((a,b) => b.length-a.length)[0];
  const escolhido = ditos.find(d => d.nome === nome || d.nome.endsWith(' '+nome) || ouvidos.get(d.nome) === nome);
  return escolhido?.texto || (ditos.length === 1 ? ditos[0].texto : ditos.length ? '' : r);
}
export const provaMedicamento = segmentoMedicamento;
const medidas = t => medidasDitas(t);
function compativel(fato, fonte, resposta) {
  return numeros(fato).every(n => numeros(resposta).includes(n)) &&
    medidas(fato).every(m => medidas(resposta).includes(m) || m.endsWith(' grau') && /febre|temperatura/.test(plano(fonte))) &&
    lado(fato).every(l => lado(fonte).includes(l)) &&
    nomes(fato).every(n => nomes(resposta).includes(n)) &&
    !/\b(?:hipotese|suspeita|provavel)\b/.test(plano(fato));
}
function indiceProva(prova, linhas) {
  if (/^\d+$/.test(prova)) return Number(prova)-1;
  const iguais = linhas.map((s,i) => plano(s) === plano(prova) ? i : -1).filter(i => i >= 0);
  if (iguais.length === 1) return iguais[0];
  if (iguais.length) return -1;
  const candidatos = linhas.map((s,i) => (' '+plano(s)+' ').includes(' '+plano(prova)+' ') ? i : -1).filter(i => i >= 0);
  return candidatos.length === 1 ? candidatos[0] : -1;
}

export function conferir(pedacos) {
  const fatos = [], descartes = [], avisos = [];
  const blocos = pedacos.map(p => ({...p, conversa: p.conversa ?? linhasDaConsulta(p.numerado).map(l => l.replace(/^\d+\s+/, '')).join('\n')}));
  const transcricao = blocos.map(p => p.conversa).join('\n');
  const mae = /\b(?:sou (?:a )?mae|oi mae|bom dia mae)\b/.test(plano(transcricao));
  const acompanhante = mae || /\b(?:sou (?:o |a )?(?:pai|responsavel|acompanhante)|o que (?:esta )?acontecendo com (?:ela|ele))\b/.test(plano(transcricao));
  let ultima = '', outro = false;
  for (const p of blocos) {
    const linhas = linhasNumeradas(p.conversa);
    const contexto = linhas.map(r => {
      const q = pergunta(ultima) ? ultima : '';
      const t = plano(r);
      if (PARENTE.test(t) && !(mae && /\b(?:meu filho|minha filha|oi mae)\b/.test(t))) outro = true;
      else if (pergunta(r) && /\b(?:voce|senhor|senhora|ela|ele)\b/.test(t) || !pergunta(r) && /^(?:tenho|tomo|uso|sinto|estou)\b/.test(t)) outro = false;
      ultima = r;
      return {q, outro};
    });
    const aviso = (i, motivo) => avisos.push({pedaco:p.id, linha:i+1, trecho:linhas[i], motivo});
    const rejeitar = (linha, motivo) => descartes.push({pedaco:p.id, linha, motivo});
    const aceitar = (tipo, valor, fato, i, origem, extras = []) => {
      const r = linhas[i], q = contexto[i].q;
      if (!fato || fatos.some(f => f.tipo === tipo && f.valor === valor && plano(f.fato) === plano(fato))) return;
      if (tipo === 'passado' && origem === 'modelo') {
        const anterior = fatos.find(f => f.tipo === tipo && f.pedaco === p.id && f.linha === i+1 && f.valor === valor);
        if (anterior && (plano(anterior.fato) === plano(literal(r)) || plano(fato) === plano(literal(r)))) {
          if (apoia(fato,r) && plano(fato) !== plano(literal(r))) anterior.fato = fato;
          return;
        }
      }
      fatos.push({id:fatos.length+1, tipo, valor, fato, origem, pedaco:p.id, linha:i+1, trecho:r, pergunta:q || null,
        provas:[...new Set([q,r,...extras].filter(Boolean))], confirmado_pelo_medico:false});
    };
    const saida = p.saida.replace(/<think>[\s\S]*?<\/think>/g, '');
    if (/<think>/i.test(saida)) rejeitar(saida, 'Resposta do modelo incompleta.');
    for (const linha of (/<think>/i.test(saida) ? '' : saida).split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      if (normal(linha) === 'nada') continue;
      const [tipoCru, valorCru, fatoCru, prova, ...resto] = linha.split('|').map(s => s.trim());
      if (resto.length || !TIPOS.includes(normal(tipoCru)) || !fatoCru || !prova) { rejeitar(linha, 'Formato inválido.'); continue; }
      let i = indiceProva(prova, linhas);
      if (i >= 0 && i < linhas.length && pergunta(linhas[i])) i++;
      if (i < 0 || i >= linhas.length || pergunta(linhas[i])) { rejeitar(linha, 'Resposta não encontrada.'); continue; }
      const r = linhas[i], {q, outro} = contexto[i];
      if (!literal(r) || /^(?:certo|ta bom|beleza|obrigad[oa]|bom dia|boa noite|boa tarde|oi|vou (?:pedir|examinar)|vamos fazer|abre a boca)\b/.test(plano(literal(r)))) {
        rejeitar(linha,'Fala sem informação clínica do paciente.'); continue;
      }
      let fato = fatoCru.replace(/^nega\s+/i,''), tipo = tipoDe(normal(tipoCru), fato, q, r);
      if (outro && tipo !== 'familia' || acompanhante && tipo !== 'familia' && /\beu (?:que|quem|tenho|tomo|uso|sou)\b/.test(plano(r)) ||
          acompanhante && ['doenca','remedio','alergia'].includes(tipo) && /^(?:tenho|uso|tomo|sou alergic)/.test(plano(r))) {
        rejeitar(linha, 'Relato sobre outra pessoa.'); continue;
      }
      if (tipo === 'familia' && !outro && !PARENTE.test(plano(q+' '+r))) { rejeitar(linha, 'Parentesco sem prova.'); continue; }
      if (tipo === 'idade' || tipo === 'sexo') {
        const ns = numeros(r), sexo = plano(r).replace(/^meu sexo (?:e )?/,'');
        if (!DUVIDA.test(plano(r)) && tipo === 'idade' && (/\b(?:idade|quantos anos)\b/.test(plano(q)) || /^(?:eu )?(?:tenho )?\d+ anos$/.test(tokensNumericos(r).join(' '))) && idadeDita(r)) aceitar(tipo,'sim',ns[0],i,'modelo');
        else if (tipo === 'sexo' && /\bsexo\b/.test(plano(q+' '+r)) && ['masculino','feminino'].includes(sexo)) aceitar(tipo,'sim',sexo.toUpperCase(),i,'modelo');
        else rejeitar(linha,'Idade ou sexo sem resposta clara.');
        continue;
      }
      if (tipo === 'remedio' && suspenso.test(plano(segmentoMedicamento(fato,r) || r))) {
        aviso(i,'Remédio interrompido ou não usado: “'+(segmentoMedicamento(fato,r) || r)+'”.');
        continue;
      }
      const alvo = alvoFato(fato);
      if (/^(?:nenhum[a]?|nada)$/.test(plano(fato)) && alvos(q).length === 1) fato = alvos(q)[0][1];
      let decisao = polaridade(fato,q,r);
      const mencoes = clausulas(r).filter(t => apoia(fato,t) || alvo && alvo[2].test(plano(t)));
      if (mencoes.some(negada) && mencoes.some(t => !negada(t))) {
        rejeitar(linha,'Respostas contraditórias; confira.'); aviso(i,'Respostas contraditórias: '+fato+'.'); continue;
      }
      const respostaConfirmou = !!decisao;
      const parcial = clausulas(r).filter(s => !negada(s) && !DUVIDA.test(plano(s)) && !/^(?:sim|isso|nao|normal|esta normal)$/.test(plano(s)));
      let resposta = tipo === 'remedio' || tipo === 'alergia' ? segmentoMedicamento(fato,r) : r;
      // Use a oração que contém o alvo, quando a resposta tem assuntos mistos.
      if (tipo === 'sintoma' && decisao?.valor === 'sim' && decisao.texto !== r) resposta = decisao.texto;
      const extras = [];
      let fonte = q+' '+resposta;
      const correcao = resposta.match(/^(.*?)[,.]\s*(?:opa|n[aã]o,? foi|n[aã]o,?|quer dizer|corrigindo)\s+(.*)$/i);
      if (tipo === 'sintoma' && correcao && lado(correcao[1]).length && lado(correcao[2]).length === 1) {
        const l = lado(correcao[2])[0];
        fonte = q+' '+correcao[1].replace(LADO,l);
        resposta = correcao[1].replace(LADO,l);
        fato = fato.replace(LADO,l);
      }
      if (tipo === 'sintoma' && /\b(?:qual|onde|lado|latejante|aperta|luz|incomoda|vai para|fazendo o que|melhorou)\b/.test(plano(q))) {
        const anterior = fatos.findLast(f => f.tipo === 'sintoma' && f.valor === 'sim' && f.pedaco === p.id && f.linha < i+1 && i+1-f.linha <= 6);
        if (anterior) { fonte += ' '+anterior.fato; extras.push(...anterior.provas); }
      }
      // Correção de lado imediatamente após a fala sobre o evento.
      const ladoVizinho = linhas[i+2] && /\b(?:qual dos dois|qual lado|qual dos ouvidos)\b/.test(plano(linhas[i+1]));
      if (tipo === 'sintoma' && ladoVizinho && lado(linhas[i+2]).length) {
        const ultimo = lado(linhas[i+2]).at(-1);
        fonte = fonte.replace(LADO,'')+' '+ultimo;
        extras.push(linhas[i+1],linhas[i+2]);
      }
      // Uma resposta narrativa pode preservar o relato literal, mesmo se o nome
      // sugerido pelo modelo for impreciso. Respostas incertas ficam em aviso.
      if (!decisao && !DUVIDA.test(plano(r)) && resposta && parcial.length && !/^(?:sim|isso|claro|correto|tenho|tive|uso|tomo|esta|estou|fiquei|ficou)$/.test(plano(r)) &&
          (!nao.test(plano(r)) || parcial.some(s => apoia(fato,s) || chaves(fato).some(c => chaves(s).includes(c)))) &&
          (apoia(fato,fonte) || aberta(q) || !q || tipo === 'remedio' || tipo === 'alergia' || tipo === 'passado' || tipo === 'doenca' || tipo === 'familia' ||
            /\b(?:doi|d[oó]i|incomoda|lateja|suei|encho[u]?|enchou|aliviou|vomitou|vomitei|consegui|pouco|vai|para dentro|subindo)\b/.test(plano(r)))) {
        decisao = {valor:'sim', texto:parcial.length === clausulas(r).length ? literal(r) : parcial.join(', ')};
      }
      if (!decisao || !resposta && ['remedio','alergia'].includes(tipo) && decisao.valor === 'sim') {
        rejeitar(linha,'Resposta sem confirmação clara.'); aviso(i,'Confira: '+fato+'.'); continue;
      }
      if (normal(valorCru) !== decisao.valor) aviso(i,'Polaridade corrigida pela resposta: '+fatoCru+' ('+(decisao.valor === 'nao' ? 'negado' : 'afirmado')+').');
      if (decisao.valor === 'nao') {
        if (tipo === 'alergia' && nomes(q).length) {
          if (!nomes(fato).some(n => nomes(q).includes(n))) { rejeitar(linha,'Alergia a substância específica.'); continue; }
        }
        if (tipo === 'remedio' && suspenso.test(plano(r))) continue;
        // Negação de um alvo específico não nega outro sintoma relacionado.
        if (alvo && alvos(q).includes(alvo) && !apoia(fato,q)) {
          const especificos = alvos(q).filter(([tp, , re]) => tp === tipo && re.test(plano(fato)));
          fato = especificos.length > 1 ? especificos.map(([,nome]) => nome).join(' e ') : alvo[1];
        }
        if (habito.test(plano(q+' '+fato))) aviso(i,'Hábito negado: '+fato+'.');
        aceitar(tipo,'nao',fato,i,'modelo'); continue;
      }
      const numFonte = resposta.replace(/\b(\d+) e (\d)\b/g, (m,a,b) => /febre|temperatura/.test(plano(q)) ? a+','+b : m);
      const nomesOuvidos = nomes(resposta).filter(n => ouvidos.has(n));
      const faltamDoses = tipo === 'remedio' && (medidas(resposta).some(m => !medidas(fato).includes(m)) || numeros(resposta).some(n => !numeros(fato).includes(n)));
      const apoio = apoia(fato, fonte) || alvo && plano(fato) === plano(alvo[1]) && (alvo[2].test(plano(r)) || alvos(q).includes(alvo) && decisao.valor === 'sim');
      // A resposta sobre temperatura e a de lateralidade completam a fala.
      if (tipo === 'sintoma' && /\b(?:febre|temperatura)\b/.test(plano(q)) && numeros(numFonte).length && /\b(?:febre|temperatura)\b/.test(plano(fato)) &&
          numeros(fato).length === 1 && numeros(fato).every(n => numeros(numFonte).includes(n)) &&
          /^(?:febre|temperatura)(?: de)? \d+(?:[.,]\d+)?(?: graus?)?(?: ontem| hoje| de madrugada)?$/.test(plano(fato)) &&
          (!/\b(?:ontem|hoje|madrugada)\b/.test(plano(fato)) || /\b(?:ontem|hoje|madrugada)\b/.test(plano(r)))) {
        aceitar(tipo,'sim',fato,i,'modelo'); continue;
      }
      const seguro = compativel(fato,fonte,numFonte) && apoio && (respostaConfirmou || apoia(fato,resposta) || extras.length && chaves(fato).some(c => chaves(resposta).includes(c))) && !faltamDoses && !nomesOuvidos.some(n => !plano(fato).includes(n));
      if (!seguro) {
        const trecho = tipo === 'remedio' || tipo === 'alergia' ? resposta : decisao.texto;
        if (tipo === 'sintoma' && ladoVizinho && lado(linhas[i+2]).length) {
          fato = literal(trecho)+' (lado '+lado(linhas[i+2]).at(-1)+')';
          aviso(i,'Confira o trecho preservado: '+fatoCru+'.'); aceitar(tipo,'sim',fato,i,'modelo',extras); continue;
        }
        if (!trecho || /^(?:sim|isso|nao|nunca|nenhum[a]?)$/.test(plano(trecho))) { rejeitar(linha,'Detalhe sem prova.'); aviso(i,'Confira: '+fato+'.'); continue; }
        fato = literal(trecho);
        aviso(i,'Confira o trecho preservado: '+fatoCru+'.');
      }
      if (tipo === 'remedio' && /\b(?:hoje|ontem)\b/.test(plano(q+' '+r)) && !atual.test(plano(fato))) fato += ' '+(/\bhoje\b/.test(plano(q+' '+r)) ? 'hoje' : 'ontem');
      for (const n of nomesOuvidos.filter(n => !nomesOuvidos.some(m => m !== n && m.endsWith(' '+n)))) aviso(i,'Confira o medicamento “'+n+'”. Sugestão: '+ouvidos.get(n)+'.');
      if (tipo === 'remedio' && !nomes(resposta).length && !/anticoncepcional/.test(plano(resposta))) {
        const sugestoes = sugestaoNome(resposta);
        aviso(i,'Confira o nome ouvido: “'+resposta+'”.'+(sugestoes.length ? ' Sugestão: '+sugestoes.join(', ')+'.' : ''));
      }
      if (habito.test(plano(q+' '+fato))) aviso(i,'Hábito relatado: '+fato+'.');
      aceitar(tipo,'sim',fato,i,'modelo',extras);
    }
    // Cada alvo fechado é avaliado separadamente, inclusive em respostas mistas.
    linhas.forEach((r,i) => {
      const {q,outro} = contexto[i];
      if (!q || pergunta(r) || outro) return;
      if (/\b(?:quantas gotas|quantos comprimidos|qual a dose|quantos mg)\b/.test(plano(q)) && medidas(r).length === 1 && !DUVIDA.test(plano(r)) && !negada(r)) {
        const anterior = fatos.filter(f => f.tipo === 'remedio' && f.valor === 'sim' && f.pedaco === p.id && f.linha === i-1);
        if (anterior.length === 1 && !medidas(anterior[0].fato).length) {
          anterior[0].fato += ' '+literal(r).toLowerCase();
          anterior[0].provas.push(q,r);
        }
      }
      if (/\b(?:idade|quantos anos)\b/.test(plano(q)) && idadeDita(r) && !DUVIDA.test(plano(r))) aceitar('idade','sim',numeros(r)[0],i,'regra');
      if (remedio.test(plano(q)) && !/alerg/.test(plano(q)) && !DUVIDA.test(plano(r))) {
        for (const d of medicamentosDitos(r)) {
          if (suspenso.test(plano(d.texto))) {
            aviso(i,'Remédio interrompido: “'+d.texto+'”.');
            continue;
          }
          if (negada(d.texto) || /\b(?:alergia|reacao)\b/.test(plano(d.texto))) continue;
          if (fatos.some(f => f.tipo === 'remedio' && f.pedaco === p.id && f.linha === i+1 && nomes(f.fato).includes(d.nome))) continue;
          let texto = literal(d.texto);
          if (/\bhoje\b/.test(plano(q)) && !atual.test(plano(texto))) texto += ' hoje';
          aceitar('remedio','sim',texto,i,'regra');
          if (ouvidos.has(d.nome)) aviso(i,'Confira o medicamento “'+d.nome+'”. Sugestão: '+ouvidos.get(d.nome)+'.');
        }
      }
      if (aberta(q) || /\b(?:nao|sem)\b/.test(plano(q))) return;
      for (const [tipo, fato, re] of alvos(q)) {
        if (tipo === 'sintoma' && /\b(?:costuma|costumava|ja teve antes)\b/.test(plano(q))) continue;
        const d = polaridade(fato,q,r);
        if (!d || d.valor === 'sim' && (['comorbidades','medicações','alergias','cirurgias','internações'].includes(fato)) || tipo === 'alergia' && nomes(q).length || /\b(?:seca|catarro|esforco)\b/.test(plano(q))) continue;
        if (!fatos.some(f => f.pedaco === p.id && f.linha === i+1 && f.tipo === tipo && (re.test(plano(f.fato)) || fato === 'tabagismo' && habito.test(plano(f.fato))))) {
          aceitar(tipo,d.valor,fato,i,'regra');
          if (fato === 'tabagismo') aviso(i,'Hábito relatado: “'+r+'”.');
        }
      }
      if (habito.test(plano(q)) && nao.test(plano(r)) && !DUVIDA.test(plano(r))) {
        aceitar('passado','nao','tabagismo',i,'regra');
        aviso(i,'Hábito negado: tabagismo.');
      }
      if (suspenso.test(plano(r)) && !medicamentosDitos(r).length && (remedio.test(plano(q)) || nomes(q).length)) aviso(i,'Remédio interrompido: “'+r+'”.');
    });
    linhas.forEach((r,i) => {
      if (pergunta(r) || fatos.some(f => f.pedaco === p.id && f.linha === i+1) || !contexto[i].q || !alvos(contexto[i].q).length) return;
      aviso(i,'Resposta sem fato aceito. Confira.');
    });
  }
  const conflitos = new Set();
  // Só retire uma medicação anterior se a interrupção nomear a mesma substância.
  const ordem = new Map(blocos.map((p,i) => [p.id,i]));
  for (const a of avisos.filter(a => /^Remédio interrompido/.test(a.motivo))) {
    const bloco = blocos[ordem.get(a.pedaco)];
    const q = linhasNumeradas(bloco.conversa)[a.linha-2] || '';
    const trecho = a.motivo.match(/“([^”]+)”/)?.[1] || a.trecho;
    const interrompidos = nomes(trecho).length ? nomes(trecho) : nomes(q);
    for (const f of fatos) {
      const anterior = ordem.get(f.pedaco) < ordem.get(a.pedaco) || f.pedaco === a.pedaco && f.linha < a.linha;
      if (f.tipo !== 'remedio' || f.valor !== 'sim' || !anterior || !nomes(f.fato).some(n => interrompidos.includes(n))) continue;
      conflitos.add(f.id);
      descartes.push({pedaco:f.pedaco,linha:f.fato+' | '+f.trecho,motivo:'Uso interrompido em resposta posterior.'});
    }
  }
  for (const f of fatos) if (fatos.some(g => g.tipo === f.tipo && g.valor !== f.valor && (plano(g.fato) === plano(f.fato) || alvoFato(g.fato) && alvoFato(g.fato) === alvoFato(f.fato) && !atual.test(plano(g.fato+' '+f.fato))))) {
    conflitos.add(f.id); avisos.push({pedaco:f.pedaco,linha:f.linha,trecho:f.trecho,motivo:'Respostas contraditórias; confira.'});
  }
  return {fatos:fatos.filter(f => !conflitos.has(f.id)).sort((a,b) => ordem.get(a.pedaco)-ordem.get(b.pedaco) || a.linha-b.linha), descartes, avisos, transcricao, mae, acompanhante, confirmado_pelo_medico:false};
}
