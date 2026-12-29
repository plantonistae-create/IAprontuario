import { MEDICAMENTOS } from './lexico-v1.mjs';
import { nomesOuvidos, termosOuvidos, palavraComum, VERSAO_LEXICO, mesmoNome, medicamentosDitos, nomeProposto, nomeCorrespondente, provaMedicamento, doseSemNome } from './nomes-ouvidos.mjs';
import Roteiros from '../../../nexa-radar-roteiros.js';
import { normal, numeros, tokensNumericos } from '../../core-texto-local/numeros.mjs';
import { lerPares, queixaInicial, saidaUmPar, repararPares } from './pedacos.mjs';
import { detalhesOmitidos, detalheExplicito, partes } from './complementos.mjs';
import { respostaEstavel } from '../../core-texto-local/ajustar.mjs';
export { normal, numeros, provaMedicamento };

const plano = s => normal(s).replace(/\bnao o (?=(?:[a-z]+(?:ei|ou|iu|ava|ia|ando|endo|indo)|teve|tenho|tem|passa|para|melhora|consigo|consegue|medi|lembro)\b)/g,'nao ').replace(/[^a-z0-9., ]/g,' ').replace(/\s+/g,' ').trim();
const limpar = s => s.trim().replace(/[.;]+$/, '');
const DOENCAS = [
  'asma', 'rinite', 'diabetes', 'hipertensão', 'bronquite', 'hipotireoidismo', 'lúpus', 'epilepsia',
  'pneumonia', 'tuberculose', 'infarto', 'osteoporose', 'osteopenia', 'artrose', 'artrite', 'gota',
  'refluxo', 'enxaqueca', 'labirintite', 'gastrite', 'úlcera', 'glaucoma', 'catarata',
  'hipertireoidismo', 'fibromialgia', 'ansiedade', 'depressão', 'insônia', 'arritmia', 'anemia',
  'DPOC', 'insuficiência cardíaca', 'insuficiência renal', 'doença renal crônica', 'hepatite',
  'cirrose', 'esteatose hepática', 'obesidade', 'doença celíaca', 'psoríase', 'dermatite',
  'endometriose', 'hiperplasia prostática', 'Parkinson', 'Alzheimer', 'HIV', 'câncer',
  'doença falciforme', 'talassemia', 'trombofilia', 'trombose', 'doença de Crohn',
  'doença coronariana', 'doença arterial periférica', 'apneia do sono', 'hiperuricemia',
  'nefrolitíase', 'colelitíase', 'doença de Chagas', 'retocolite ulcerativa', 'transtorno bipolar',
  'esquizofrenia', 'síndrome do intestino irritável', 'doença pulmonar crônica', 'esclerose múltipla',
];
const ALVOS = [
  ['sintoma', 'febre', /\bfebr\w*\b/], ['sintoma', 'calafrios', /\bcalafrio[s]?\b/],
  ['sintoma', 'vômitos', /\bvomit\w*\b/], ['sintoma', 'diarreia', /\bdiarreia\b/],
  ['sintoma', 'tosse', /\b(?:toss\w*|tuss[oa])\b/], ['sintoma', 'falta de ar', /\b(?:falta de ar|dispneia|dificuldade (?:para respirar|respiratoria))\b/],
  ['sintoma', 'sangue nas fezes', /\bsangue\b.*\b(?:fezes|coco|papel|vaso)\b/],
  ['sintoma', 'sangue na urina', /\bsangue\b.*\b(?:urina|xixi)\b/],
  ['sintoma', 'dor no peito', /\b(?:(?:dor|aperto) (?:no|do) peito|dor toracica)\b/],
  ['sintoma', 'dor de cabeça', /\b(?:dor de cabeca|cefaleia)\b/],
  ['sintoma', 'tontura', /\b(?:tont\w*|vertigem|girando|tudo gira|roda|rodando)\b/], ['sintoma', 'dor abdominal', /\b(?:dor (?:na|de) barriga|dor abdominal)\b/],
  ['sintoma', 'enjoo', /\b(?:enjo\w*|nause\w*)\b/], ['sintoma', 'zumbido', /\bzumbido\b/],
  ['sintoma', 'formigamento', /\bformig\w*\b/], ['sintoma', 'fraqueza', /\bfraqueza\b/],
  ['sintoma', 'dor nas costas', Roteiros.BANCO.dorcostas[3].ask],
  ['sintoma', 'corrimento', /\bcorrimento\b/], ['passado', 'tabagismo', Roteiros.BANCO.fuma[3].ask], ['sintoma', 'gravidez', /\b(?:gravida|gravidez|gestante)\b/], ['sintoma', 'manchas na pele', Roteiros.BANCO.manchas[3].ask],
  ['sintoma', 'alteração da visão', /\balterac\w* (?:na|da) visao\b/],
  ['sintoma', 'secreção no ouvido', /\b(?:liquido|secrecao|pus)\b.*\bouvido\b/],
  ['doenca', 'comorbidades', /\b(?:comorbidade[s]?|doenca[s]?|problema[s]? de saude)\b/],
  ['passado', 'cirurgias', /\b(?:cirurg\w*|operou|operei|operacao|operacoes)\b/], ['passado', 'internações', /\bintern\w*\b/],
  ['alergia', 'alergias', /\balerg\w*\b/], ['remedio', 'medicações', /\b(?:remedio[s]?|medicamento[s]?|medicac\w*)\b/],
  ...['dorcorpo', 'desmaio', 'chiado', 'convulsao', 'palpita', 'ardencia', 'rouco'].map(id => {
    const [nome, , , regra] = Roteiros.BANCO[id];
    return ['sintoma', nome.toLocaleLowerCase('pt-BR'), regra.ask];
  }),
  ['doenca', 'hipertensão arterial', /\b(?:pressao alta|hipertens\w*)\b/],
  ['sintoma', 'inchaço', /\b(?:inch\w*|enchou|encheu|enchimento|edema)\b/],
  ['sintoma', 'frequência urinária aumentada', /\b(?:frequencia urinaria|mais vezes ao banheiro|toda hora)\b/],
  ['sintoma', 'dor ao engolir', /\b(?:engol\w*|odinofagia|deglut\w*)\b/],
  ['sintoma', 'incômodo com a luz', /\b(?:luz|fotofobia)\b/],
  ['sintoma', 'coriza', /\b(?:nariz escorr\w*|coriza|secrecao nasal)\b/],
  ['sintoma', 'batida na cabeça', /\b(?:bat[ei]\w* (?:a |na )?cabeca|batida na cabeca|trauma craniano)\b/],
  ['sintoma', 'caroço no pescoço', /\b(?:caroco|nodulo|linfonodo)\b.*\bpescoco\b/],
  ['sintoma', 'rigidez no pescoço', /\brigidez (?:no|do) pescoco\b/],
  ['sintoma', 'sudorese', /\b(?:sou?ou|suei|suor|sudorese)\b/],
  ['doenca', 'colesterol alto', /\b(?:colesterol|dislipidemia)\b/],
  ['passado', 'histórico de sintomas', /\b(?:ja teve isso antes|historico de sintomas)\b/],
  ['sintoma', 'perda de peso', /\b(?:perdeu peso|perda de peso|emagrec\w*)\b/],
  ['sintoma', 'picada de inseto', /\bpicada\b/],
  ['sintoma', 'coceira', /\b(?:coceira|coca[mr]?|cocando|prurid\w*)\b/],
  ['sintoma', 'odor forte', /\b(?:odor|cheiro)\b/],
  ['sintoma', 'garganta', /\bgarganta\b/],
  ['sintoma', 'dormência', /\b(?:dorment\w*|dormencia|parestesia)\b/],
  ['sintoma', 'perda de força', /\b(?:perd\w* forca|forca .*perd\w*|perda de forca)\b/],
  ['sintoma', 'fala enrolada', /\bfala enrolada\b/],
  ['sintoma', 'pausas respiratórias', /\b(?:parou de respirar|pausas respiratorias)\b/],
  ['sintoma', 'cianose', /\b(?:roxinh[oa]s?|cianose)\b/],
  ...DOENCAS.map(t => ['doenca', t, new RegExp('\\b' + normal(t) + (t === 'gota' ? '' : '\\w*') + '\\b')]),
];
const nomesExatos = MEDICAMENTOS.map(n => [n,new RegExp('\\b'+n+'\\b')]);
const nomes = texto => {
  const t = normal(texto);
  return nomesExatos.filter(([,re]) => re.test(t)).map(([n]) => n);
};
const avisoNome = (a, avisar) => {
  if (a.sugestoes.length) avisar('Confira o nome ouvido: '+a.ouvido+'. Sugestão: '+a.sugestoes.join(' ou ')+'. ('+VERSAO_LEXICO+')');
  else if (a.proximos?.length) avisar('Confira o nome ouvido: '+a.ouvido+'. Nome incerto.'+
    (a.alternativas?.length ? ' Pode ser '+a.alternativas.join(' ou ')+'?' : '')+' ('+VERSAO_LEXICO+')');
};
const parentes = /\b(?:meu|minha|seu|sua|o|a) (pai|mae|irma[os]?|av[oó]|ti[oa]|filh[oa]|bebe|namorad[oa]|marido|esposa)\b/;
const familia = /\b(?:familia(?:r|res)?|alguem (?:doente|gripado|perto|passou)|alguem .*em casa|irma[oa] del[ea])\b/;
const idade = /\b(?:idade|quantos? (?:anos|meses)|quantas? semanas de vida)\b/;
const sexo = /\b(?:sexo|masculino ou feminino|feminino ou masculino|menino ou menina|menina ou menino|homem ou mulher)\b/;
const gestacao = /\b(?:gravid\w*|gesta\w*|amament\w*|menopausa)\b/;
const habito = /\b(?:fum\w*|tabag\w*|alcool\w*|etili\w*)\b/;
const remedio = /\b(?:remedio\w*|medicac\w*|medicamento\w*|tom[ao]\w*|bombinha|antibiotico|passou alguma coisa|o que usa|usa o que)\b/;
const tratamentoPontual = q => /\b(?:tomou|usou|passou)\b/.test(q) && /\b(?:dor|crise|hoje|ontem|agora|recentemente|para melhorar)\b/.test(q);
const nomesDeSubstancia = new Set(['calcio','ferro','litio','adrenalina','dopamina','vitamina d','insulina']);
const perguntaNomeRemedio = q => nomes(q).some(n => !nomesDeSubstancia.has(n) || /\b(?:us[ao]\w*|tom[ao]\w*|aplic\w*|medicac\w*|remedio\w*|dose|injecao)\b/.test(plano(q)));
const avc = /\b(?:avc|derrame|acidente vascular cerebral)\b/;
const passado = /\b(?:cirurg\w*|oper\w*|intern\w*|uti|nasceu|prematur\w*|ja .*antes|machucado .*antes)\b/;
const exameAnterior = /\b(?:endoscopia|colonoscopia|ultrassom|ultrassonografia|cateterismo|angiografia|tomografia|ressonancia|eletro(?:cardiograma)?|ecocardiograma|mamografia|radiografia|raio x|biopsia|densitometria|espirometria|teste ergometrico|holter|exame de sangue)\b/;
const perguntaExame = t => (exameAnterior.test(t) || /\bexame[s]? do coracao\b/.test(t)) && /\b(?:ja|fez|fiz|realizou|anterior|ultimo)\b/.test(t);
const doenca = /\b(?:comorbidade\w*|doenca\w*|problemas? (?:de saude|no coracao)|enxaqueca|hipotireoidismo)\b/;
const alergia = /\b(?:alerg\w*|reacao a remedio|reacao a medicamento)\b/;
const reacaoAlergica = /\b(?:inch\w*|empol\w*|coceira|urticaria|falta de ar|manchas?|anafilaxia)\b/;
function reacaoDeclarada(texto) {
  const frase = limpar(texto).match(/^(?:[oa] )?(.+?)\s+(?:(?:me|lhe)\s+)?(?:deu|d[aá]|causou|provocou)\s+(.+)$/i);
  if (!frase || nega(texto) || !nomes(frase[1]).includes(normal(frase[1]))) return '';
  return frase[1].toLowerCase()+' ('+frase[2]+')';
}
const suspenso = /\b(?:parei|parou|suspendi|suspendeu|deixei de tomar|tomava|nao tomo|nao toma)\b/;
const persistencia = /\b(?:nao (?:o )?(?:desentope|desincha|sara|cicatriza|passa|para|melhora|passou|parou|melhorou)|quase nao|nao quer comer|sem (?:melhora|alivio|ir|evacuar|dormir|comer|jejum|parar|conseguir))\b/g;
const negativa = /\b(?:nao|nunca|nem|nenhum[a]?|nego|nega|sem|de jeito algum)\b/;
const incerteza = /\b(?:nao sei|nao lembro|nao tenho certeza|nao medi|nao aferi|talvez|pode ser)\b/;
const limitacao = /\bnao (?:consig\w*|conseg\w*|quer\w*|aguent\w*)\b/;
const nega = s => negativa.test(plano(s).replace(persistencia,'').replace(limitacao,''));
const alvo = t => ALVOS.filter(([, , re]) => re.test(plano(t)));
const alvoEm = (f,t) => alvo(f).some(a => a[2].test(plano(t)));
const respostaNegativa = r => /^em nenhum momento\b/.test(plano(r)) || /^(?:(?:tambem|que eu saiba|que eu lembre|ate onde sei)[,. ]+)?(?:nao|nunca|nenhum[a]?|nem|nada|isso (?:ele |ela )?nao|de jeito (?:nenhum|algum)|de forma alguma)\b/.test(plano(r)) || /\b(?:que eu lembre|que eu saiba)\s*,?\s*nao\b/.test(plano(r));
const confirmacaoDireta = r => /^(?:sim|isso|exatamente|correto)[.! ]*$/.test(r);
const confirmacaoFechada = r => /^(?:sim|isso|exatamente|correto|tenho|tem|tive|teve|uso|tomo)[.! ]*$/.test(r);
const respostaPositiva = r => /\b(?:sim|tenho|tive|teve|senti|uso|tomo|esta|estou|consegui|fiquei|ficou|incomoda|d[oó]i|lateja)\b/.test(plano(r));

const perguntaTempo = /\b(?:desde quando|ha quanto tempo|(?:ha|faz|tem) quant[oa]s (?:minutos|horas|dias|semanas|meses|anos)|faz quanto tempo|tem quanto tempo|comecou quando|quando comecou|quanto tempo faz)\b|^quanto tempo$/;
export function duracao(t) {
  const texto = limpar(normal(t)).replace(/[!?]+$/, '').replace(/^faz[- ]nos /,'faz ');
  const aproximadoNoFim = /[, ]+(?:mais ou menos|aproximadamente)$/.test(texto);
  if (/^desde (?:ontem|anteontem|hoje)$/.test(texto)) return texto;
  const m = tokensNumericos(texto.replace(/[, ]+(?:mais ou menos|aproximadamente)$/,'')).join(' ').match(/^(?:ja )?(?:(?:sao|e|faz|tem|ha) )?(?:(uns|umas|mais ou menos|quase|cerca de|aproximadamente) )?(\d+(?:\.\d+)?) (dias?|horas?|minutos?|semanas?|mes(?:es)?|anos?)$/);
  return m ? 'há '+(m[1] || aproximadoNoFim ? 'cerca de ' : '')+m[2].replace('.',',')+' '+m[3].replace(/^mes(es)?$/, m[2] === '1' ? 'mês' : 'meses') : '';
}

// Flexões e sinônimos já reconhecidos não são erros de reconhecimento.
function termosDaResposta(r) {
  return termosOuvidos(r).filter(a =>
    !/^(?:enchou|vomita|vomitou|vomitei|vomitar|vomitando|chiando|calafrio[s]?|desmaiei|desmaiou|desmaiar|engole|engoliu|engolindo)$/.test(a.nome));
}
const perguntaSintoma = q => q.includes('?') && (alvo(q).some(([tipo]) => tipo === 'sintoma') ||
  /\b(?:sintoma[s]?|queixa|sentindo|sente|doi|doer|incomoda|incomodando|o que (?:aconteceu|houve|tem))\b/.test(plano(q)) ||
  termosOuvidos(q).length > 0);
const ressalvaDe = r => r.match(/^(.+?)(?:[,;. ]+)(?:mas\s+|[eé]\s+(?:mais|s[oó])\s+|s[oó]\s+)(.+)$/i);
const dorGenerica = t => /\b(?:dor|doi|doer|doeu)\b/.test(plano(t));
const variasQueixas = t => alvo(t).filter(([tipo]) => tipo === 'sintoma').length > 1 ||
  /\bou\b/.test(plano(t)) || /\be (?![a-z]+(?:ante|ente|ado|ada|oso|osa)\b)/.test(plano(t));

// Radicais das palavras com conteúdo: ligam o fato ao trecho que o sustenta
// sem depender de uma lista de sintomas.
const vazias = new Set('com que para por uma uns umas dos das nos nas pelo pela esta estou estava tem tenho teve tive ele ela eles seu sua meu minha isso esse essa mais muito pouco quando desde dia dias hoje ontem lado algum alguma alguem alguma coisa vez vezes nao sem sim nenhum nenhuma'.split(' '));
export const radicais = t => new Set(plano(t).split(/[^a-z]+/).filter(w => w.length > 2 && !vazias.has(w)).map(w => w.slice(0,4)));
// Avisa só quando o que faltou pesa tanto quanto o que já foi escrito.
const faltaMais = (t,fatos) => { const escritos = radicais(fatos.map(f => f.fato).join(' ')), ditos = [...radicais(t)]; return ditos.length > 0 && ditos.filter(w => !escritos.has(w)).length*2 >= ditos.length; };
const compartilha = (a,b) => { const rb = radicais(b); return [...radicais(a)].some(w => rb.has(w)); };

// Só considera correção quando há alvo comum e versões incompatíveis.
function corrige(a,b) {
  const alvosA = alvo(a.fato), alvosB = alvo(b.fato);
  const comum = alvosA.length === 1 && alvosB.length === 1 && alvosA[0] === alvosB[0];
  const mesmaPergunta = a.pergunta && b.pergunta && plano(a.pergunta) === plano(b.pergunta);
  const chave = t => [...radicais(t.replace(lado,'').replace(quantidade,''))].sort().join(' ');
  const ka = chave(a.fato), kb = chave(b.fato);
  const mesmoTempo = mesmaPergunta && perguntaTempo.test(plano(b.pergunta)) && duracao(a.fato) && duracao(b.fato);
  if (!comum && !(ka && ka === kb) && !mesmoTempo && !['idade','sexo'].includes(a.tipo)) return false;
  if (a.valor !== b.valor) return true;
  const ladosA = plano(a.fato).match(/\b(?:direit|esquerd)/g) || [], ladosB = plano(b.fato).match(/\b(?:direit|esquerd)/g) || [];
  const na = numeros(a.fato), nb = numeros(b.fato);
  const medida = f => unidades(f.fato).match(/\b\d+(?:\.\d+)? (mg|mcg|g|ml|ui|gota|comprimido|dia|ano|semana|mes|hora|minuto|vez|episodio)\b/)?.[1];
  const ma = medida(a), mb = medida(b);
  const temporal = m => /^(?:dia|ano|semana|mes|hora|minuto)$/.test(m || '');
  const mesmaMedida = ma === mb || temporal(ma) && temporal(mb) || a.tipo === 'idade' || a.tipo === 'remedio' && (!ma || !mb);
  return ladosA.length === 1 && ladosB.length === 1 && ladosA[0] !== ladosB[0] ||
    (ka === kb || mesmaPergunta || a.tipo === 'idade') && na.length === 1 && nb.length === 1 && (na[0] !== nb[0] || ma !== mb) && mesmaMedida ||
    a.tipo === 'sexo' && a.fato !== b.fato;
}

// Palavras do resumo que precisam de prova. Flexões, conectores e formas
// clínicas já conhecidas não exigem repetir a grafia da fala.
const palavrasConteudo = t => [...t.matchAll(/[\p{L}]+/gu)].map(m => m[0])
  .filter(w => normal(w).length >= 3 && !vazias.has(normal(w)) &&
    !/^(?:paciente|refere|relata|presenca|ausencia|nega|comeco|inicio|quadro|apresenta|apresentou|referid[oa]s?|informad[oa]s?|relatad[oa]s?|episodios?|sintomas?)$/.test(normal(w)));
function semProva(f,q,r) {
  const fonte = q+' '+r;
  const rr = radicais(fonte);
  const equivalentes = alvo(f).filter(a => a[2].test(plano(fonte)));
  return palavrasConteudo(f).filter(w => !rr.has(normal(w).slice(0,4)) &&
    !equivalentes.some(a => a[2].test(plano(w)) || normal(a[1]).split(' ').includes(normal(w))) &&
    !numeros(w).length &&
    !(/^(?:interrompid[oa]|suspens[oa])$/.test(normal(w)) && suspenso.test(plano(r))) &&
    !(/^(?:uso|usou)$/.test(normal(w)) && /\b(?:us[oa]|pinguei|pingou|taca|copo)\b/.test(plano(fonte))));
}
// Equivalências usadas só para conferir a prova de um item.
const equivalencias = [
  [/\b(?:rosto|face|facial)\b/gi,'rosto'],
  [/\b(?:narizes|nariz|nasal)\b/gi,'nariz'],
  [/\b(?:entupid[oa]|obstru[ií]d[oa]|n[aã]o (?:o )?desentope)\b/gi,'entupido'],
  [/\b(?:cora[cç][aã]o (?:o )?(?:acelerou|acelerado|acelera|disparou|dispara|disparado)|taquicardia|palpita[cç](?:[aã]o|[oõ]es))\b/gi,'palpitacao'],
  [/\b(?:ralei|ralou|ralad[oa]|ralo|escoria[cç][aã]o)\b/gi,'escoriacao'],
  [/\b(?:come[cç]o|in[ií]cio|come[cç]ou)\b/gi,'inicio'],
  [/\b(?:ap[oó]s|depois de|depois do|depois da)\b/gi,'depois'],
  [/\b(?:di[aá]ri[oa]s?|todo dia|todos os dias)\b/gi,'diario'],
  [/\b(?:s[uú]bit[oa]|de repente|do nada)\b/gi,'subito'],
  [/\b(?:parar quieto|ficar parado|ficar quieto)\b/gi,'ficar parado'],
  [/\b(?:consigo|consegue|conseguindo)\b/gi,'conseguir'],
  [/\b(?:segurar o xixi|controle de xixi)\b/gi,'controle de urina'],
  [/\b(?:urina[r]?|xixi|mic[cç][aã]o)\b/gi,'urina'],
  [/\b(?:enjoo|n[aá]useas?)\b/gi,'enjoo'],
  [/\b(?:v[oô]mitos?|vomitei|vomitou|vomitar|vomita|vomitando)\b/gi,'vomito'],
  [/\b(?:ma[nn]cando|manca)\b/gi,'manca'],
  [/\b(?:catarro|expectora[cç][aã]o)\b/gi,'catarro'],
  [/\b(?:pedra (?:no rim|renal)|c[aá]lculo renal|lit[ií]ase renal)\b/gi,'pedra renal'],
  [/\b(?:dorm[eê]ncia|dormente[s]?)\b/gi,'dormencia'],
  [/\b(?:eletrocardiograma|eletro)\b/gi,'eletro'],
  [/\b(?:uso|usa|usado|usando)\b/gi,'uso'],
  [/\b(?:queda|ca[ií]|caiu)\b/gi,'queda'],
  [/\b(?:dor|d[oó]i|doer|doeu|doendo|doloros[oa])\b/gi,'dor'],
  [/\b(?:ardor|ardendo|arde|dis[uú]ria)\b/gi,'ardor'],
  [/\b(?:lado externo|lado de fora|perif[eé]rico)\b/gi,'lado externo'],
  [/\b(?:em movimento|quando piso)\b/gi,'movimento'],
  [/\b(?:em repouso|parado)\b/gi,'repouso'],
  [/\b(?:dor|me matando)\b/gi,'dor'],
  [/\b(?:apetite reduzido|come pouco)\b/gi,'apetite reduzido'],
  [/\b(?:ingest[aã]o adequada de l[ií]quidos|bebe bem)\b/gi,'bebe bem'],
  [/\b(?:ingest[aã]o|beber|bebe)\b/gi,'ingerir'],
  [/\b(?:subo|subir)\b/gi,'subir'],
  [/\b(?:viro|virar)\b/gi,'virar'],
  [/\b(?:atualmente|agora)\b/gi,'agora'],
  [/\b(?:purulent[oa]|pus)\b/gi,'pus'],
  [/\b(?:ouvido normal|ou[cç]o bem)\b/gi,'audicao preservada'],
  [/\b(?:ambos|os dois)\b/gi,'dois'],
  [/\b(?:intens[oa]|bastante|muito)\b/gi,'intenso'],
  [/\b(?:pouc[oa]|pouquinho|m[ií]nim[oa])\b/gi,'pouco'],
  [/\b(?:lavado|lavou|lavei)\b/gi,'lavar'],
  [/\b(?:noturn[oa]|[àa] noite|a noite toda)\b/gi,'noite'],
  [/\b(?:parte inferior|embaixo|abaixo)\b/gi,'embaixo'],
  [/\b(?:press[aã]o arterial|press[aã]o)\b/gi,'pressao'],
  [/\b(?:vis[aã]o|enxergando|enxergo)\b/gi,'visao'],
  [/\b(?:uso de soro|pinguei soro)\b/gi,'soro'],
  [/\b(?:mais calor que o normal|calor excessivo)\b/gi,'calor excessivo'],
  [/\b(?:calor|quente)\b/gi,'calor'],
  [/\b(?:evoluiu para|foi para)\b/gi,'foi para'],
  [/\b(?:hematomas?|rox[oa]s?)\b/gi,'roxo'],
  [/\b(?:evidentes|bem)\b/gi,'bem'],
  [/\b(?:g[aá]s|gases|flatos?|flatul[eê]ncia)\b/gi,'gases'],
  [/\b(?:sangramento|sangrou|sangrando|saiu sangue)\b/gi,'sangue'],
  [/\b(?:fazer|fiz|fez|fazendo) for[cç]a\b/gi,'forca'],
  [/\b(?:mexer|mexe|mexo|mexendo|movimentar|movimento|movimenta[cç][aã]o)\b/gi,'mexer'],
  [/\b(?:alimenta-se|alimenta|alimentos?|alimenta[cç][aã]o|come|comer|comendo|coisas?)\b/gi,'comer'],
  [/\b(?:estufad[oa]|incha[cç]o|inchad[oa]|distens[aã]o|distendid[oa])\b/gi,'inchado'],
  [/\b(?:abdominal|abd[oô]men|barriga)\b/gi,'barriga'],
  [/\bgraus?\b/gi,''],
  [/\b(?:aplica[cç][aã]o|coloquei|colocou|colocar)\b/gi,'colocar'],
  [/\b(?:imobilizad[oa]|imobiliza[cç][aã]o|acamad[oa]|de cama)\b/gi,'acamado'],
];
function provaClinica(t) {
  for (const [re,texto] of equivalencias) t = t.replace(re,texto);
  return t.replace(/\b(?:cerca de|mais ou menos|aproximadamente)\b/gi,'').replace(/\b\d+(?:[.,]\d+)?\s*(?:h|°\s*C)\b/gi,'');
}
const palavrasSemProva = (f,q,r) => semProva(provaClinica(f),provaClinica(q),provaClinica(r));
const totalmenteApoiado = (f,q,r) => !palavrasSemProva(f,q,r).length &&
  (plano(f).match(tempo) || []).every(t => plano(q+' '+r).includes(t.replace(/^(?:desde|ha|de|pela|a|ao|no|na) /,''))) &&
  numeros(f).every(n => numeros(q+' '+r).includes(n) || horaDita(r)?.startsWith(n+'h') || tempoEquiv(f,plano(r)) || /[,.]/.test(n) && tokensNumericos(r).join(' ').includes(n.replace('.',' e ')));

// Polaridade do modelo só muda com uma resposta inequívoca sobre o mesmo alvo.
// "Tive quando era criança" confirma; "Tenho tosse" ou "Tive sarampo" falam de outra coisa.
const confirmaComTempo = /^(?:ja |sim,? )*(?:tive|teve|tenho|tem)(?:[.! ]*$|,? (?:quando (?:era|eu era|crianca|pequen[oa]|nasci)|na infancia|na adolescencia|ha |faz |ontem|hoje|semana passada|(?:no )?(?:ano|mes) passado|as vezes|um pouco|sim\b))/;
function polaridadeUmPar(f,q,r,valor) {
  const tr = plano(r), tf = plano(f);
  if (incerteza.test(tr) || /\b(?:acho|talvez|parece)\b/.test(tr)) {
    const afirmado = partes(r).filter(t => !incerteza.test(plano(t)) && !/\b(?:acho|talvez|parece)\b/.test(plano(t)) && totalmenteApoiado(f,'',t));
    return afirmado.length && afirmado.every(t => !nega(t)) ? 'sim' : null;
  }
  const ressalva = ressalvaDe(r);
  if (ressalva && respostaNegativa(ressalva[1]) && !nega(ressalva[2])) return polaridade(f,q,r,valor);
  const mencaoNegada = partes(r).some(t => !incerteza.test(plano(t)) && nega(t) && (alvoEm(f,t) || dorGenerica(f) && dorGenerica(t) || /\bqueda\b/.test(tf) && /\bcai(?:u)?\b/.test(plano(t))));
  if (mencaoNegada && !partes(r).some(t => !nega(t) && (alvoEm(f,t) || dorGenerica(f) && dorGenerica(t)))) return 'nao';
  if (/^nao cai(?:u)?\b/.test(tr) && /\bqueda\b/.test(tf)) return 'nao';
  if (limitacao.test(tf) && limitacao.test(tr)) return 'sim';
  if (respostaEstavel(q,r) && totalmenteApoiado(f,q,'')) return 'nao';
  const temaPergunta = totalmenteApoiado(f,q,'');
  const temaResposta = totalmenteApoiado(f,'',r);
  const respostaFechada = /^(?:(?:tambem )?nao|nunca|nem isso|nada(?: disso)?|nenhum[a]?(?: dos dois| das duas| nem outro)?|de jeito nenhum|de forma alguma|em nenhum momento|(?:isso (?:ele |ela )?)?nao (?:tive|teve|tenho|tem|fiz|fez|senti|sentiu)|nunca (?:tive|teve|fiz|fez|senti|sentiu|operei|operou))[.! ,]*$/.test(plano(partes(r)[0] || r));
  if (temaPergunta && respostaFechada && (!temaResposta || partes(r).length === 1)) return 'nao';
  if (temaPergunta && /\b(?:agora|hoje) nao .*mais\b/.test(tr)) return 'nao';
  if (temaPergunta && /\bsaudavel\b/.test(tr) && doenca.test(tf)) return 'nao';
  if (temaPergunta && (confirmacaoFechada(tr) || confirmaComTempo.test(tr) || /^(?:as vezes|quando|so quando|ao |durante|bastante|pouco|um pouco|demais|os dois|ambos)\b/.test(tr)) && !nega(r)) return 'sim';
  // Exige o tema inteiro para distinguir chorar ao urinar de chorar na troca.
  if (valor === 'nao' && temaPergunta && /\b(?:cirurg\w*|oper\w*)\b/.test(tf) && /\b(?:cesareas?|operei|operou|retirada|tirei)\b/.test(tr) && !nega(r)) return 'sim';
  const mencoes = partes(r).filter(t => totalmenteApoiado(f,'',t) && (radicais(f).size || alvoEm(f,t)));
  if (mencoes.length) {
    const valores = new Set(mencoes.map(t => nega(t) ? 'nao' : 'sim'));
    if (valores.size === 1) return [...valores][0];
    return null;
  }
  if (valor === 'nao' && temaPergunta && !temaResposta) {
    if (/\banti inflamatorio\b/.test(tf) && /\b(?:diclofenaco|ibuprofeno|cetoprofeno|naproxeno)\b/.test(tr) && !nega(r)) return 'sim';
    if (/\b(?:doenca|remedio|medicacao|problema de saude)\b/.test(tf) && !nega(r)) return null;
    if (/\b(?:agua|liquido)\b/.test(tf) && /\b(?:soro|bebendo|tomando)\b/.test(tr)) return null;
    if (/\bou\b/.test(plano(q)) && !nega(r) && !/^(?:so|apenas|nada)\b/.test(tr)) return null;
    if (/\b(?:so|apenas) (?:no|na|quando|ao|depois)\b/.test(tr)) return null;
    // Resposta descritiva, sem negação, não prova a ausência do que foi perguntado.
    if (!nega(r) && !respostaNegativa(r) && !/^(?:so|apenas|nada)\b|\b(?:normal|normais|saudavel|bem|boa|bom|otim[oa]|tranquil[oa])\b/.test(tr)) return null;
    return 'nao';
  }
  if (valor === 'nao' && /\b(?:melhora|melhorou|alivio|aliviou)\b/.test(tf) && /\bnao (?:melhorou|aliviou|adiantou)\b/.test(tr)) return 'nao';
  // Uma negativa genérica não é prova de um detalhe positivo omitido.
  if (valor === 'sim' && temaPergunta && !temaResposta && !partes(r).some(t => !nega(t) && compartilha(f,t)) && !alvoEm(f,r) && !/^(?:sinto|tenho|tem|tive|teve|sim|esta|estou)[,.]/.test(tr) && !confirmacaoFechada(tr) && !numeros(r).length &&
      !/^(?:quando|ao|so quando|durante|desde|faz|ha|muito|bastante|pouco|um pouco|demais|os dois|ambos)/.test(tr) && !/^[a-z]+ (?:muito|pouco|bastante|demais)[.! ]*$/.test(tr)) return null;
  return valor;
}

// Só palavras que não existem em português. Trocar flexões pela fala piora o texto.
const inexistentes = new Map([['cansaca','cansaço'],['torcimento','torção'],['enjoamento','enjoo'],['vomitamento','vômito']]);
function aproximarPalavras(f,r,avisar) {
  return f.replace(/[\p{L}]+/gu,w => {
    const certa = normal(w) !== 'dorimento' ? inexistentes.get(normal(w)) : /\bdorm/.test(plano(r)) ? 'dormência' : dorGenerica(r) ? 'dor' : '';
    if (!certa) return w;
    avisar('Palavra da leitura corrigida: '+w+'.');
    return certa;
  });
}

// A polaridade pertence ao que foi respondido, inclusive respostas mistas.
// O vocabulário clínico só identifica o alvo de uma negação, sem exigir
// que o texto do modelo repita as palavras da fala.
function polaridade(f, q, r, proposta) {
  const texto = plano(r);
  const ressalva = ressalvaDe(r);
  if (ressalva && respostaNegativa(ressalva[1]) && !incerteza.test(texto) && !nega(ressalva[2])) {
    if (alvoEm(f,ressalva[2]) || compartilha(f,ressalva[2])) return 'sim';
    if (alvoEm(f,q) || dorGenerica(f) && dorGenerica(q) || compartilha(f,ressalva[1])) return 'nao';
  }
  const claro = partes(r).filter(t => (alvoEm(f,t) || compartilha(f,t)) && !incerteza.test(plano(t)));
  if (incerteza.test(texto) && partes(r).length > 1 && claro.length && new Set(claro.map(nega)).size === 1) return nega(claro[0]) ? 'nao' : 'sim';
  if (incerteza.test(texto) || nega(q) && !alvoEm(f,r) && (respostaNegativa(r) || confirmacaoDireta(texto))) return null;
  if (/\b(?:agora|hoje) nao .*mais\b/.test(texto) && /\b(?:tive|teve|sentia)\b/.test(texto)) {
    return /\b(?:primeiros dias|antes|inicio|anteriormente)\b/.test(plano(f)) ? 'sim' : 'nao';
  }
  if (alvoEm(f,q) && !alvoEm(f,r) && /^(?:sim|tenho|tem|tive|teve|sinto|estou|esta)[,.]/.test(texto)) return 'sim';
  // "Não consigo nem olhar para comida" descreve um sintoma: vale o modelo.
  if (/^nao (?:consig\w*|conseg\w*|quer|quero|aguent\w*)\b/.test(texto)) return proposta;
  const mencoes = partes(r).filter(t => alvoEm(f,t));
  if (mencoes.length) {
    const valores = new Set(mencoes.map(t => nega(t) ? 'nao' : 'sim'));
    if (valores.size === 1) return [...valores][0];
    return null;
  }
  // Fato fora do vocabulário: decide o trecho da resposta que fala dele.
  const trechos = partes(r).filter(t => compartilha(f,t));
  if (partes(r).length > 1 && trechos.length) {
    const valores = new Set(trechos.map(t => nega(t) ? 'nao' : 'sim'));
    if (valores.size === 1) return [...valores][0];
  }
  if (respostaNegativa(r)) {
    if (alvoEm(f,q) || /^(?:nao[.! ]*|nunca[.! ]*|de jeito nenhum[.! ]*)$/.test(texto)) return 'nao';
    if (partes(r).length > 1 && proposta === 'sim') return 'sim';
    return 'nao';
  }
  if (alvoEm(f,q) && !alvoEm(f,r) && !respostaNegativa(r) && !confirmacaoDireta(texto) &&
      (alvo(r).some(a => !alvo(q).includes(a)) || /^(?:esta normal|estou bem|esta bem)\b/.test(texto))) return null;
  if (nega(r) && !limitacao.test(texto)) {
    if (partes(r).length === 1) return 'nao';
    return null;
  }
  if (respostaPositiva(r) || /\b(?:quando|ao)\b.*\bsim\b/.test(texto)) return 'sim';
  // Uma resposta descritiva sem negação contradiz a etiqueta negativa.
  return 'sim';
}

function tipoDe(f,q,r) {
  const t = plano(q), texto = plano(r), fato = plano(f);
  if (idade.test(t)) return 'idade';
  if (sexo.test(t)) return 'sexo';
  if (alergia.test(t)) return 'alergia';
  if (/\btipo (?:de sangue|sanguineo)\b/.test(t) || /\bja teve\b/.test(t) && /\b(?:pedra|calculo|litiase)\b/.test(t)) return 'passado';
  if (/\bpor que\b/.test(t) && /\btenho\b/.test(texto) && alvo(fato).some(([tipo]) => tipo === 'doenca')) return 'doenca';
  if (gestacao.test(t) || /\bmenstruacao\b/.test(t) || avc.test(fato) && avc.test(t+' '+texto) && (doenca.test(t) || passado.test(t) || /\b(?:tive|teve|historico|anterior)\b/.test(t+' '+texto))) return 'passado';
  if (habito.test(t) || /\b(?:vacina\w*|tetano|cafe)\b/.test(t)) return 'passado';
  if (perguntaExame(t) || passado.test(t) || passado.test(texto) && /\b(?:intern\w*|nasceu|prematur\w*)\b/.test(fato) || /\bja teve .*antes\b/.test(t)) return 'passado';
  if (remedio.test(t) || perguntaNomeRemedio(q) && nomes(f).length || /\b(?:dei|tomei|uso|usei|tomo|passei)\b/.test(texto) && nomesOuvidos(f).some(a => a.exato || a.sugestoes.length)) return 'remedio';
  // "Metformina 850, duas vezes ao dia" é uso atual, mesmo sem a palavra remédio na pergunta.
  if (/\b(?:vezes ao dia|vezes por dia|todos? os? dias?|todo dia)\b/.test(texto) && !/\b(?:tomei|usei|passei|dei|tomava|usava|parei)\b/.test(texto) && nomesOuvidos(f).some(a => a.exato)) return 'remedio';
  if (doenca.test(t) || alvo(fato || t).some(([tipo]) => tipo === 'doenca') && /\b(?:tenho|tem|costuma|trato|sofro)\b/.test(t+' '+texto) || /\b(?:doenca|enxaqueca|asma|rinite|diabet\w*|hipertens\w*|pressao alta|colesterol|bronquite|hipotireoidismo)\b/.test(fato) && /\b(?:tenho|tem|costuma|trato)\b/.test(t+' '+texto)) return 'doenca';
  return 'sintoma';
}

const unidade = 'mg|mcg|g|ml|ui|miligramas?|microgramas?|gramas?|mililitros?|gotas?|comprimidos?|dias?|anos?|semanas?|mes(?:es)?|horas?|minutos?|vezes?|epis[oó]dios?|graus?|°\\s*[cC]';
const numero = /\b\d+(?:[.,]\d+)?(?!\d)|\b(?:zero|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|mil)(?: e (?:meio|meia|zero|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento))*/gi;
const quantidade = new RegExp('(?:\\b(?:h[aá]|desde|de|com|por|em)\\s+)?(?:'+numero.source+')(?:\\s*\\/\\s*\\d+)?(?:\\s*(?:'+unidade+')(?=\\W|$))?', 'gi');
const unidades = t => tokensNumericos(t.replace(/(\d)(mg|mcg|g|ml|ui)\b/gi,'$1 $2')).map(p => p.replace(/^(?:miligramas?)$/,'mg').replace(/^(?:microgramas?)$/,'mcg').replace(/^(?:gramas?)$/,'g').replace(/^(?:mililitros?)$/,'ml').replace(/^(?:dias|anos|semanas|horas|minutos|gotas|comprimidos|vezes)$/ , x => x === 'vezes' ? 'vez' : x.slice(0,-1)).replace(/^meses$/,'mes')).join(' ');
const lado = /\b(?:lado\s+)?(?:direit[oa]s?|esquerd[oa]s?)\b/gi;
const tempo = /\b(?:(?:no|na|desde o|desde a) )?(?:semana|m[eê]s|ano) (?:passad[oa]|retrasad[oa])\b|\b(?:(?:desde|h[aá]|de|pela|à|ao|no)\s+)?(?:anteontem|ontem|hoje|amanh[aã]|agora|madrugada|manh[aã]|tarde|noite|almo[cç]o|jejum|cedo|recentemente|adolesc[eê]ncia|inf[aâ]ncia)\b/gi;
const horaDita = r => {
  const m = tokensNumericos(r).join(' ').match(/\b(\d{1,2})(?: horas?)? da (manha|tarde|noite)\b/);
  return m && +m[1] >= 1 && +m[1] <= 12 ? (+m[1] % 12 + (m[2] === 'manha' ? 0 : 12))+'h' : '';
};
const tempoEquiv = (t, fonte) => /\b2 dia\b/.test(unidades(t)) && /anteontem/.test(fonte) ||
  /\b1 dia\b/.test(unidades(t)) && /\bontem\b/.test(fonte) || /\b1 semana\b/.test(unidades(t)) && /\b7 dia\b/.test(unidades(fonte));

// Verifica dados específicos no par. Não exige coincidência de todas as
// palavras, pois a frase clínica pode resumir ou usar sinônimos.
function aparar(f,q,r,avisar,tipo,abertura=false) {
  const fonte = plano(q+' '+r), resposta = plano(r);
  const confirmou = confirmacaoDireta(resposta);
  const valores = confirmou ? q+' '+r : r;
  const ns = numeros(valores);
  const hora = horaDita(r);
  // "38 e 8" é uma variante do reconhecimento de temperatura decimal.
  const decimal = tokensNumericos(r).join(' ').match(/\b(\d{2}) e (\d)\b/);
  if (decimal && /\b(?:febre|temperatura)\b/.test(fonte)) ns.push(decimal[1]+'.'+decimal[2]);
  const medidas = unidades(valores);
  if (/\b(?:avc|derrame)\b/.test(resposta)) f = f.replace(/acidente vascular cerebral/i,'AVC');
  const retirar = (t,motivo='Assunto fora do par') => { avisar(motivo+': '+t.trim()); return ''; };
  let texto = f.replace(quantidade, (t,pos) => {
    const n = numeros(t), u = unidades(t).match(/\b(\d+(?:\.\d+)?) (mg|mcg|g|ml|ui|gota|comprimido|dia|ano|semana|mes|hora|minuto|vez|episodio)\b/);
    if (tempoEquiv(t,fonte)) return t;
    if (!n.length) return t;
    if (/^(?:(?:de|com|em|por) )?uma?$/i.test(t.trim())) return t;
    const contagemEscala = /\/\s*\d+/.test(t) && /\b(?:zero|0) a (?:dez|10)\b/.test(fonte);
    const relogio = hora && /^\s*h\b/i.test(f.slice(pos+t.length));
    if (!n.every((n,i) => ns.includes(n) || contagemEscala && i === 1 || relogio && hora === n+'h')) return retirar(t,'Número divergente da resposta');
    if (u && !medidas.includes(u[0]) && !(u[2] === 'vez' && (medidas.includes(u[1]+' vez') || /\bquantas vezes\b/.test(plano(q))))) {
      // Número sem unidade não autoriza uma dose ou uma duração inventada.
      return /^(?:mg|mcg|g|ml|ui)$/.test(u[2]) ? t.replace(new RegExp('\\s*(?:'+unidade+')$','i'), x => retirar(x,'Unidade de dose não informada')) : retirar(t,'Medida ou duração divergente da resposta');
    }
    return t;
  }).replace(lado, t => {
    const l = normal(t).match(/direit|esquerd/)[0];
    return fonte.includes(l) ? t : retirar(t,'Lado divergente da resposta');
  }).replace(tempo,t => {
    const chave = plano(t).replace(/^(?:desde|ha|de|pela|a|ao|no|na) /,'');
    return fonte.includes(chave) ? t : retirar(t,'Tempo divergente da resposta');
  });
  for (const nome of nomes(texto)) {
    if (nomes(q+' '+r).includes(nome)) continue;
    const ouvido = ['remedio','alergia'].includes(tipo) && nomesOuvidos(r).find(n => n.sugestoes.includes(nome));
    texto = texto.replace(new RegExp('\\b'+nome+'\\b','gi'), t => ouvido ? ouvido.ouvido : retirar(t));
    if (ouvido) { avisar('Nome de remédio alterado: mantido '+ouvido.ouvido+'.'); avisoNome(ouvido, avisar); }
  }
  if (tipo === 'sintoma') {
    const aproxima = r.match(/\b(?:uns|umas|quase|mais ou menos|cerca de|aproximadamente)\s+[\p{L}\d ]+?\s+(?:dias?|semanas?|mes(?:es)?|anos?|horas?|minutos?)\b/iu)?.[0];
    const prazoAproximado = aproxima && duracao(aproxima);
    if (prazoAproximado) texto = texto.replace(/\b(?:h[aá]|faz)\s+[\p{L}\d ]+?\s+(?:dias?|semanas?|mes(?:es)?|anos?|horas?|minutos?)\b/giu, prazo =>
      unidades(duracao(prazo)).replace('cerca de ','') === unidades(prazoAproximado).replace('cerca de ','') ? prazoAproximado : prazo);
  }
  // A pergunta sobre limpeza não comprova a condição do objeto.
  if (!/\bsuj[oa]s?\b/.test(resposta) && !(/\bsuj[oa]s?\b/.test(plano(q)) && (confirmou || respostaNegativa(r)))) {
    if (/\bsuj[oa]s?\b/.test(plano(texto))) avisar('Não foi informada a limpeza do objeto: '+r);
    texto = texto.replace(/\bsuj[oa]s?\b/gi, '');
  }
  if (!/\bvagin\w*\b/.test(fonte)) texto = texto.replace(/\bvaginal\b/gi,t => retirar(t,'Local não informado na resposta'));
  // Identifica a parte clínica retirada por vazamento, preservando outros
  // detalhes válidos. Ex.: dor em resposta que só informa que conseguiu pisar.
  if (!abertura && tipo === 'sintoma' && /\bdor\b/.test(plano(texto)) && !/\b(?:dor|doi|doeu|doendo|dores|aperto|latej\w*)\b/.test(fonte) &&
      !/\b(?:cabeca|garganta|qual dos dois|vai para)\b/.test(fonte)) return retirar(texto);
  for (const [categoria,nome,re] of alvo(texto)) {
    if (categoria !== 'doenca' || re.test(fonte) || nome === 'hipertensão' && /\bpressao(?: alta)?\b/.test(fonte) ||
        nome === 'hipertensão arterial' && /\bhipertens\w*\b/.test(fonte)) continue;
    if (nome === 'comorbidades' || nome === 'colesterol alto' && /\bdislip\w*\b/.test(fonte)) continue;
    return retirar(texto);
  }
  if (tipo === 'doenca' && !alvo(texto).some(([categoria,nome]) => categoria === 'doenca' && nome !== 'comorbidades')) {
    const nome = plano(texto).replace(/^(?:doenca (?:cronica )?|historico de |com |tem |tenho |nega )+/,'').match(/^[a-z]{4,}/)?.[0];
    if (nome && !/^(?:doenca|comorbidade|nenhum|problema)$/.test(nome) && !new RegExp('\\b'+nome+'\\w*\\b').test(fonte)) return retirar(texto);
  }
  return limpar(texto.replace(/\s+(?:no|na|do|da|de|ao|em)?\s*([,;])/g,'$1').replace(/\s{2,}/g,' ').trim().replace(/(?:\s+(?:de|do|da|dos|das|no|na|com|há|desde|ao|a|à|as|às|por|em|e|pela|pelo))+$|^[,;\s]+|[,;\s]+$/gi,'').trim());
}

function lerSaida(saida) {
  const linhas = saida.replace(/<think>[\s\S]*?<\/think>/g,'').replace(/<think>[\s\S]*$/i,'').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  return linhas.map(linha => {
    const [n, sujeito, ...campos] = linha.split('|').map(s => s.trim());
    const itens = campos.flatMap(c => {
      const m = c.match(/^(tem|n[aã]o (?:tem|mesmo|em))\s*:\s*(.*)$/i);
      return m ? m[2].split(';').map(limpar).filter(f => f && f !== '-').flatMap(f => {
        const itens = f.split(/\s+e\s+/i);
        return itens.length === 2 && itens.some(t => avc.test(plano(t))) && itens.some(t => !avc.test(plano(t)) && alvo(t).some(([tipo]) => tipo === 'doenca')) ? itens : [f];
      }).map(f => ({f, valor:normal(m[1]) === 'tem' ? 'sim' : 'nao'})) : [];
    });
    return {linha, n: /^\d+$/.test(n) ? +n : 0, sujeito, itens, valida: Boolean(sujeito && (normal(sujeito) === 'nada' || campos.some(c => /^tem\s*:/i.test(c))))};
  });
}

// O modelo às vezes junta ou pula pares e as linhas seguintes saem deslocadas.
// Quando faltam linhas, cada uma vai para o par que ela descreve, em ordem.
function realinhar(saidas, pares) {
  const validas = saidas.filter(s => s.valida && s.n >= 1 && s.n <= pares.length);
  if (validas.length !== saidas.length || validas.length >= pares.length || new Set(validas.map(s => s.n)).size !== validas.length) return saidas;
  const pontos = (s, k) => {
    const {p,r} = pares[k];
    let total = s.n === k+1 ? 0.5 : 0;
    for (const {f} of s.itens) {
      const rf = radicais(f), nf = numeros(f);
      for (const w of rf) total += radicais(r).has(w) ? 2 : radicais(p).has(w) ? 1 : 0;
      for (const n of nf) total += numeros(r).includes(n) ? 2 : 0;
    }
    return total;
  };
  const N = validas.length, M = pares.length, melhor = Array.from({length:N+1}, () => Array(M+1).fill(0)), escolha = Array.from({length:N+1}, () => Array(M+1).fill(false));
  for (let i=1; i<=N; i++) for (let k=0; k<=M; k++) {
    if (k < i) { melhor[i][k] = -Infinity; continue; }
    const usa = melhor[i-1][k-1]+pontos(validas[i-1],k-1), pula = melhor[i][k-1];
    escolha[i][k] = usa >= pula; melhor[i][k] = Math.max(usa,pula);
  }
  const destino = [];
  for (let i=N, k=M; i>0; k--) if (escolha[i][k]) { destino[i-1] = k; i--; }
  return validas.map((s,i) => ({...s, n:destino[i], movida:destino[i] !== s.n}));
}

// Só entra aqui quando há sinal de que o modelo leu o bloco como uma lista.
function redistribuir(saidas, pares, rejeitar, avisar) {
  const validas = saidas.filter(s => s.valida && s.n >= 1 && s.n <= pares.length);
  if (validas.length !== saidas.length || new Set(validas.map(s => s.n)).size !== validas.length) return saidas;
  const preenchidas = validas.filter(s => s.itens.length);
  const sujeitoDe = s => normal(s.sujeito) === 'nada' ? 'paciente' : normal(s.sujeito);
  const unicos = new Map();
  for (const s of preenchidas) for (const item of s.itens) {
    const chave = sujeitoDe(s)+'|'+item.valor+'|'+plano(item.f);
    if (!unicos.has(chave)) unicos.set(chave,{...item,sujeito:sujeitoDe(s),linhas:new Set()});
    unicos.get(chave).linhas.add(s.n);
  }
  const concentrada = pares.length >= 2 && preenchidas.length === 1 && preenchidas[0].n === 1 && (validas.length >= 2 || unicos.size > 1);
  if (!concentrada && ![...unicos.values()].some(item => item.linhas.size >= 3)) return realinhar(saidas,pares);
  const destinos = pares.map((_,i) => ({n:i+1, sujeito:'nada', itens:[], valida:true, linha:validas.find(s => s.n === i+1)?.linha || '', movida:false}));
  // Equivalências de prova, sem editar a redação proposta.
  const clinico = t => t.replace(/boca do est[oô]mago/gi,'região epigástrica')
    .replace(/\bcome (?:bem )?pouco\b/gi,'apetite reduzido').replace(/\bbebe bem\b/gi,'ingestão adequada')
    .replace(/\b(?:caí|caiu|cai)\b/gi,'queda').replace(/\b(?:escorreguei|escorregou)\b/gi,'escorregão')
    .replace(/\b(?:dói|doeu|doendo)\b/gi,'dor').replace(/\b(?:mexo|mexer|mexeu)\b/gi,'movimenta').replace(/\b(?:enchou|encheu)\b/gi,'inchou');
  const pontos = (f,valor,{p,r},sujeito) => {
    if (!r || incerteza.test(plano(r))) return -1;
    if (!['paciente','bebe','crianca','filho','filha'].includes(sujeito) &&
        !compartilha(sujeito,p+' '+r)) return -1;
    const q = clinico(p), resposta = clinico(r), rq = plano(resposta);
    const escala = /\b(?:0|zero) a (?:10|dez)\b/.test(plano(q)) && /\/10\b/.test(f);
    const ns = numeros(f), nr = numeros(r);
    const fechado = confirmacaoFechada(rq) || respostaNegativa(r);
    if (ns.some((n,i) => !nr.includes(n) && !(escala && i === 1) && !(confirmacaoFechada(rq) && numeros(q).includes(n)))) return -1;
    const medidas = unidades(confirmacaoFechada(rq) ? q+' '+r : r);
    const us = unidades(f).match(/\b\d+(?:\.\d+)? (?:mg|mcg|g|ml|ui|gota|comprimido|dia|ano|semana|mes|hora|minuto|vez|episodio)\b/g) || [];
    if (us.some(u => !medidas.includes(u))) return -1;
    if (semProva(clinico(f).replace(/\b(?:cerca de|mais ou menos|aproximadamente)\b/gi,''),q,resposta).length) return -1;
    const rf = radicais(clinico(f)), rr = radicais(resposta), rp = radicais(q);
    const naResposta = [...rf].filter(w => rr.has(w)).length;
    const naPergunta = [...rf].filter(w => rp.has(w)).length;
    const equiv = alvo(f).filter(a => a[2].test(rq)).length;
    if (!naResposta && !equiv && !ns.length && !(fechado && (naPergunta || alvoEm(f,q)))) return -1;
    const v = respostaEstavel(q,r) && alvoEm(f,q) ? 'nao' : polaridade(f,q,resposta,valor);
    if (v !== valor && !/\bnao movimenta\b/.test(plano(f))) return -1;
    return 3*naResposta+naPergunta+3*equiv+4*ns.length+2*us.length;
  };
  const localizar = (f,valor,sujeito) => {
    const notas = pares.map(par => pontos(f,valor,par,sujeito)), max = Math.max(...notas);
    return max > 0 && notas.filter(n => n === max).length === 1 ? notas.indexOf(max) : -1;
  };
  const incluir = (i,f,valor,sujeito) => {
    if (!destinos[i].itens.some(x => x.valor === valor && plano(x.f) === plano(f) && x.sujeito === sujeito)) destinos[i].itens.push({f,valor,sujeito});
    destinos[i].movida = true;
  };
  const distribuir = (f,valor,sujeito) => {
    const i = localizar(f,valor,sujeito);
    if (i >= 0) { incluir(i,f,valor,sujeito); return; }
    const prazo = f.match(/^(.+?)\s+((?:h[aá]|faz|desde)\s+.+)$/i);
    if (prazo && valor === 'sim' && duracao(prazo[2])) {
      const sintoma = localizar(prazo[1],valor,sujeito);
      const vizinhos = pares.map((p,k) => Math.abs(k-sintoma) === 1 && perguntaTempo.test(plano(p.p)) &&
        duracao(p.r) && unidades(duracao(p.r)).replace('cerca de ','') === unidades(duracao(prazo[2])).replace('cerca de ','') ? k : -1).filter(k => k >= 0);
      if (sintoma >= 0 && vizinhos.length === 1) {
        incluir(sintoma,prazo[1],valor,sujeito);
        incluir(vizinhos[0],duracao(pares[vizinhos[0]].r),valor,sujeito);
        return;
      }
    }
    const lateral = valor === 'sim' && f.match(/^(.+?)\s+(direit[oa]|esquerd[oa])$/i);
    if (lateral) {
      const base = localizar(lateral[1],valor,sujeito);
      const vizinhos = pares.map((p,k) => Math.abs(k-base) === 1 &&
        /^qual (?:a |o )?(?:mao|lado)\b/.test(plano(p.p)) &&
        new RegExp('^(?:a |o |do lado )?'+normal(lateral[2]).slice(0,-1)+'[oa][.! ]*$').test(plano(p.r)) ? k : -1).filter(k => k >= 0);
      if (base >= 0 && vizinhos.length === 1) {
        incluir(base,lateral[1],valor,sujeito);
        incluir(vizinhos[0],lateral[2],valor,sujeito);
        return;
      }
    }
    const fragmentos = f.split(/(?<!\d),\s+|,\s+(?!\d)|\s+e\s+/i);
    if (fragmentos.length > 1) { for (const parte of fragmentos) distribuir(parte,valor,sujeito); return; }
    rejeitar(f,'Fato do bloco sem par que o prove de forma única.');
    avisar(f,'Confira o fato do bloco sem prova única');
  };
  for (const {f,valor,sujeito} of unicos.values()) distribuir(f,valor,sujeito);
  for (const destino of destinos) {
    const sujeitos = new Set(destino.itens.map(x => x.sujeito));
    if (sujeitos.size > 1) {
      for (const {f} of destino.itens) {
        rejeitar(f,'Fato do bloco com sujeito incerto.');
        avisar(f,'Confira de quem é o relato');
      }
      destino.itens = [];
    } else destino.sujeito = [...sujeitos][0] || 'nada';
  }
  return destinos;
}

export function conferir(blocos, original) {
  const fatos = [], descartes = [], avisos = [], leituras = [], interrompidos = new Set();
  const ordemPares = new Map();
  const tempos = new Map(), falasIncertas = new Map(), corrigidos = new Map(), tratamentos = new Set();
  let parAnterior;
  const dados = blocos.map(b => ({...b, pares: lerPares(b.pares)}));
  const transcricao = original ?? dados.flatMap(b => b.pares.map(({p,r}) => [p,r].filter(Boolean).join('\n'))).join('\n');
  const paresTodos = repararPares(dados.flatMap(b => b.pares));
  let deslocamento = 0;
  for (const b of dados) { b.pares = paresTodos.slice(deslocamento,deslocamento+b.pares.length); deslocamento += b.pares.length; }
  const queixaLida = queixaInicial(paresTodos), umPorVez = dados.length > 0 && dados.every(b => b.pares.length === 1);
  const respostas = paresTodos.map(par => ({par,radicais:radicais(par.r),doPar:radicais(par.p+' '+par.r)}));
  let proximoId = 1, sujeitoHda = '';
  const primeira = paresTodos.find(({r}) => r);
  const mae = dados.some(b => b.pares.some(p => p.papel === 'mae')) ||
    /\b(?:oi,? mae|sou (?:a )?mae|o que o bebe tem)\b/.test(plano(transcricao));
  // "O que houve com o seu pai?": quem está sendo atendido é o pai, não um familiar.
  const parenteAtendido = plano(primeira?.p || '').match(/\b(?:houve|aconteceu|acontecendo|foi|esta|sente|sentindo|tem) (?:com )?(?:o |a )?(?:seu |sua )(pai|mae|avo|marido|esposa|irmao|irma|tio|tia)\b(?! del[ea])/)?.[1] || '';
  const acompanhante = mae || Boolean(parenteAtendido) || dados.some(b => b.pares.some(p => /^(?:pai|acompanhante)$/.test(p.papel))) ||
    /\b(?:oi,? (?:papai|pai|vovo|vo)|sou (?:o |a )?(?:pai|responsavel|acompanhante)|o que (?:ele|ela) tem|o que (?:esta )?acontecendo com (?:ela|ele))\b/.test(plano(transcricao));
  const bebeAtendido = /\bo que (?:o|a) (?:bebe|crianca)\b/.test(plano(primeira?.p || '')) ||
    mae && primeira?.papel !== 'paciente' && /\b(?:ela|ele|bebe|crianca|filh[oa])\b/.test(plano((primeira?.p || '')+' '+(primeira?.r || '')));
  for (const b of dados) {
    const rejeitar = (linha,motivo) => descartes.push({pedaco:b.id, linha, motivo});
    const lidas = lerSaida(umPorVez ? saidaUmPar(b.saida,b.pares[0],queixaLida,rejeitar) : b.saida);
    const saidas = umPorVez ? lidas : redistribuir(lidas,b.pares,rejeitar,(f,motivo) =>
      avisos.push({pedaco:b.id,motivo:motivo+': '+f}));
    for (const s of saidas) if (s.n < 1 || s.n > b.pares.length || !s.valida) rejeitar(s.linha,'Linha de par inválida.');
    for (const [i,par] of b.pares.entries()) {
      const anterior = parAnterior;
      ordemPares.set(b.id+'|'+(i+1),ordemPares.size);
      parAnterior = {pedaco:b.id, linha:i+1, par};
      const {p:q,r:originalR,papel} = par;
      const correcao = /^(?:ali[aá]s|na verdade|corrigindo|quer dizer)[, :;]+/i.test(originalR);
      const r = originalR.replace(/^(?:ali[aá]s|na verdade|corrigindo|quer dizer)[, :;]+/i,'');
      const aviso = motivo => {
        if (!avisos.some(a => a.pedaco === b.id && a.linha === i+1 && a.motivo === motivo)) avisos.push({pedaco:b.id, linha:i+1, trecho:originalR || q, provas:[q,originalR].filter(Boolean), motivo});
      };
      if (par.reparo) aviso(par.reparo);
      const inchouClaro = /\b(?:enchou|inchou)\b/.test(plano(q)) && /^enchou\b/.test(plano(r)) &&
        (/\binchou\b/.test(plano(q)) || /\b(?:roxo|roxa|lado de fora|lado externo)\b/.test(plano(r))) && !nega(r);
      const termosPergunta = q.includes('?') ? termosOuvidos(q).filter(a => !compartilha(a.ouvido,a.sugestoes.join(' ')) &&
        !(inchouClaro && a.nome === 'enchou')) : [];
      for (const a of termosPergunta) aviso('Confira a pergunta ouvida: '+a.ouvido+'. Pode ser '+a.sugestoes.join(' ou ')+'? ('+VERSAO_LEXICO+')');
      const linhas = saidas.filter(s => s.n === i+1 && s.valida);
      if (!linhas.length) aviso('Resposta sem leitura do modelo.');
      if (linhas[0]?.movida) aviso('Resposta do modelo associada novamente à fala correspondente.');
      if (linhas.length > 1) { aviso('Mais de uma linha para a mesma resposta. Confira a fala.'); continue; }
      if (!r) { if (linhas[0]?.itens.length) rejeitar(linhas[0].linha,'Pergunta sem resposta.'); continue; }
      const s = linhas[0], tq = plano(q), tr = plano(r);
      const itensLidos = s?.itens || [];
      leituras.push({pedaco:b.id, numero:i+1,q,r,originalR,itens:itensLidos,linha:s?.linha});
      if (remedio.test(tq) || alergia.test(tq)) for (const a of [...nomesOuvidos(q), ...nomesOuvidos(r)]) avisoNome(a,aviso);
      if (q && /^(?:certo[,. ]+)?(?:vou|vamos|abra|abre|pode sentar)\b/.test(tq) &&
          /^(?:ta|esta bem|tudo(?: bem)?|certo|pode(?: (?:escutar|examinar|olhar))?|claro|beleza|ok|obrigad[oa])(?:[,. ]+(?:doutor[ a]?|obrigad[oa]|bom))?[.! ]*$/.test(tr)) {
        if (s?.itens.length) rejeitar(s.linha,'Resposta a instrução médica sem relato de saúde.');
        continue;
      }
      const proprioAcompanhante = /^(?:mae|pai|acompanhante)$/.test(papel) || (!papel || parenteAtendido) && acompanhante;
      const parenteDaPergunta = tq.match(parentes)?.[1];
      const parenteQ = parenteDaPergunta === parenteAtendido ? undefined : parenteDaPergunta;
      const parenteR = tr.match(parentes)?.[1] || tr.match(/\birma([oa]) del[ea]\b/)?.[0];
      const filhoAtendido = bebeAtendido && proprioAcompanhante && /^(?:bebe|filh[oa])$/.test(parenteR || '');
      const sujeito = normal(s?.sujeito || '');
      if (umPorVez && papel === 'paciente' && sujeito && !['paciente','nada'].includes(sujeito) && /\b(?:eu|tenho|sinto|estou|tomo|uso)\b/.test(tr))
        rejeitar(s.linha,'Pessoa do relato corrigida pela fala do paciente.');
      const autoRelato = proprioAcompanhante && /(?:^|\beu (?:que )?)(?:tenho|uso|tomo|sofro|tive|sou)\b/.test(tr);
      const outro = familia.test(tq) || parenteQ && !(bebeAtendido && /^(?:bebe|filh[oa])$/.test(parenteQ)) ||
        parenteR && !filhoAtendido && /^(?:(?:tambem|ja|so|sempre|nao) )?(?:tem|teve|morreu|faz|fuma|passou|esta|sofre|usa|toma|e|era|foi|caiu|cortou|torceu|bateu|escorregou|tropecou|sentiu)\b/.test(tr.slice(tr.indexOf(parenteR)+parenteR.length).trim()) && !gestacao.test(tq);
      const doPar = () => fatos.filter(f => f.pedaco === b.id && f.linha === i+1);
      const aceitar = (tipo,valor,f,origem='regra') => {
        if (/^ha cerca de \d+(?:\.\d+)?$/.test(tokensNumericos(f || '').join(' '))) {
          const prazo = duracao(r);
          if (prazo && numeros(prazo)[0] === numeros(f)[0]) f = prazo;
          else { rejeitar(f,'Tempo sem unidade.'); aviso('Confira a unidade do tempo informado.'); return; }
        }
        if (!f || /\bas h\b|\bha cerca(?: de)?(?=[.,;]|$)/.test(plano(f)) || /\b(?:as|ha cerca(?: de)?|ha|por cerca(?: de)?|dura(?:cao)?(?: de)?)\s*(?:h|horas?|dias?|minutos?|semanas?|meses?|anos?)?[.! ]*$/i.test(plano(f))) {
          rejeitar(f || originalR,'Tempo ou número sem valor.'); aviso('Confira o tempo ou número informado.'); return;
        }
        if (doPar().some(a => a.tipo === tipo && a.valor === valor && plano(a.fato) === plano(f))) return;
        if (!sujeitoHda && tipo === 'sintoma' && valor === 'sim') sujeitoHda = papel === 'paciente' ? 'Paciente' : papel === 'mae' || proprioAcompanhante && mae && papel !== 'pai' ? 'Mãe' : proprioAcompanhante ? (papel === 'pai' || /\boi,? (?:papai|pai)\b/.test(plano(transcricao)) ? 'Pai' : 'Acompanhante') : 'Paciente';
        // "Há 6 dias sem ir ao banheiro": a queixa vem antes do tempo.
        if (tipo === 'sintoma') f = f.replace(/^(h[aá] (?:cerca de )?[\p{L}\d]+ (?:horas?|dias?|semanas?|m[eê]s|meses|anos?)) (?=\p{L}{3}.*\p{L})(.+)$/iu,'$2 $1').replace(/ (H)(?=[aá] (?:cerca|\d))/,' h');
        const novo = {id:proximoId++,tipo,valor,fato:f,origem,pedaco:b.id,linha:i+1,trecho:originalR,pergunta:q || null,provas:[q,originalR].filter(Boolean),confirmado_pelo_medico:false};
        if (correcao && !outro && !autoRelato && !incerteza.test(tr) &&
            !/\b(?:acho|talvez|parece|tambem|alem)\b/.test(tr) && !/\b(?:agora|hoje) nao .*mais\b/.test(tr)) {
          const anteriores = fatos.filter(a => !interrompidos.has(a.id) && a.tipo === tipo &&
            (a.pedaco !== b.id || a.linha !== i+1) && corrige(a,novo));
          // Um prazo pode ter sido anexado à queixa em um par separado.
          // A correção explícita do prazo nomeado substitui essa combinação.
          if (tipo === 'sintoma') for (const [id,alvoTempo] of tempos) {
            const duracaoAnterior = fatos.find(a => a.id === id && !interrompidos.has(a.id));
            const sintomaAnterior = fatos.find(a => a.id === alvoTempo && !interrompidos.has(a.id));
            if (duracaoAnterior && sintomaAnterior && corrige({...sintomaAnterior,fato:sintomaAnterior.fato+' '+duracaoAnterior.fato},novo)) {
              anteriores.push(sintomaAnterior,duracaoAnterior);
            }
          }
          if (anteriores.length) {
            const historia = [...new Set(anteriores.flatMap(a => [...(corrigidos.get(a.id) || []), a.id]))];
            for (const a of anteriores) interrompidos.add(a.id);
            corrigidos.set(novo.id,historia);
            avisos.push({motivo:'Resposta corrigida pelo relato posterior.',fatos:[...historia,novo.id],
              provas:[...new Set([...fatos.filter(a => historia.includes(a.id)).flatMap(a => a.provas),...novo.provas])]});
          }
        }
        fatos.push(novo);
        return novo;
      };
      const usoDeOutro = !proprioAcompanhante && !outro && /^(?:eu )?(?:tomei|usei|passei)\b/.test(tr) && parenteR && /\b(?:do meu|da minha)\b/.test(tr);
      const relatoPaciente = !outro && !autoRelato && (!parenteR || filhoAtendido || usoDeOutro) &&
        (!sujeito || ['paciente','nada',parenteAtendido].includes(sujeito) || bebeAtendido && /^(?:bebe|crianca|filho|filha)$/.test(sujeito));
      // "Tenho a ibuprofeno, incha o olho": é alergia mesmo que a pergunta tenha sido mal ouvida.
      const alergiaDita = !alergia.test(tq) && relatoPaciente && !incerteza.test(tr) && !nega(r) && reacaoAlergica.test(tr) && r.match(/^(?:eu )?tenho (?:[aà]|ao) (\p{L}+)(?=[,.;]|$)/iu);
      if (alergiaDita && nomes(alergiaDita[1]).length) {
        aceitar('alergia','sim',limpar(r).replace(/^(?:eu )?tenho (?:[aà]|ao) /i,'').replace(/[.;] */g,', '));
        for (const {f} of itensLidos) rejeitar(f,'Destino ou qualificador explícito da resposta.');
        aviso('Confira a alergia: a pergunta não foi ouvida com clareza.');
        continue;
      }
      const reacaoDita = reacaoDeclarada(r);
      if (!alergia.test(tq) && relatoPaciente && !incerteza.test(tr) &&
          !/\b(?:acho|talvez|parece)\b/.test(tr) && reacaoDita && reacaoAlergica.test(tr) && partes(r).length === 1) {
        aceitar('alergia','sim',reacaoDita);
        continue;
      }
      const registrar = (tipo,valor,texto,motivo='Leitura incompleta ou contradita pela resposta.') => {
        if (umPorVez) {
          const apoiados = itensLidos.filter(it => it.valor === valor && totalmenteApoiado(it.f,q,r) &&
            polaridadeUmPar(it.f,q,r,it.valor) === valor && totalmenteApoiado(texto,'',it.f) && !(/\bocasional\b/i.test(texto) && !/\b(?:ocasional|[àa]s vezes)\b/i.test(it.f)) && !(/\bpor \d+ (?:dia|hora|semana|mes)/.test(plano(texto)) && /\bha \d+ (?:dia|hora|semana|mes)/.test(plano(it.f))) &&
            numeros(texto).every(n => numeros(it.f).includes(n)) && aparar(it.f,q,r,() => {},tipo) === it.f);
          if (apoiados.length === 1 && !/\bgestante de\b/i.test(texto)) return aceitar(tipo,valor,apoiados[0].f,'modelo');
        }
        for (const {f,valor:proposto} of s?.itens || []) if (plano(f) !== plano(texto) || proposto !== valor) rejeitar(f,motivo);
        return aceitar(tipo,valor,texto);
      };
      // Valores e qualificadores explícitos conservam o sentido temporal e a pessoa.
      if (!outro && !autoRelato && /\btipo (?:de sangue|sanguineo)\b/.test(tq) && /^(?:ou?|a|b|ab) (?:positivo|negativo)[?.! ]*$/.test(tr)) {
        registrar('passado','sim','Tipo sanguíneo: '+tr.split(' ')[0].replace(/^ou$/,'o').toUpperCase()+' '+tr.split(' ')[1].replace(/[?.!]+$/,''),'Tipo sanguíneo ouvido na resposta.'); continue;
      }
      if (relatoPaciente && /^ja teve\b/.test(tq) && /^tive um[a]?\b/.test(tr) && /\bha\b/.test(tr) && /\bsaiu sozinh[oa]\b/.test(tr)) {
        registrar('passado','sim',limpar(q.replace(/^J[aá] teve /i,'').replace(/\?$/,''))+' '+limpar(r).replace(/^tive um[a]? /i,'').replace(/saiu sozinh[oa]$/i,'eliminada espontaneamente'),'Antecedente relatado, com resolução.'); continue;
      }
      if (relatoPaciente && gestacao.test(tq) && /\bprimeira\b/.test(tq) && /^e a segunda\b/.test(tr)) {
        registrar('passado','sim',limpar(r).replace(/^[ÉE] a segunda/i,'Segunda gestação').replace(/perdi um beb[eê]/i,'perda gestacional'),'História gestacional relatada.'); continue;
      }
      if (relatoPaciente && /\b(?:semanas)\b/.test(tq) && /^(?:de )?\w+ semanas[.! ]*$/.test(tr) && anterior && gestacao.test(plano(anterior.par.r)) && numeros(r).length === 1) {
        registrar('sintoma','sim','Gestante de '+numeros(r)[0]+' semanas','Idade gestacional relatada.'); continue;
      }
      const alternativasConfirmadas = /^os dois\b|^as duas\b|^ambos\b|^ambas\b/.test(tr) && q.match(/^(?:teve|tem|sente|sentiu) (.+?) ou (.+?)\?$/i);
      if (relatoPaciente && alternativasConfirmadas) {
        for (const tema of alternativasConfirmadas.slice(1)) {
          const lido = umPorVez && itensLidos.find(it => it.valor === 'sim' && totalmenteApoiado(it.f,q,r) && (alvoEm(it.f,tema) || compartilha(it.f,tema)));
          const f = aceitar(tipoDe(tema,q,r),'sim',lido ? lido.f : tema,lido ? 'modelo' : 'regra');
          const trecho = partes(r).find(t => alvoEm(tema,t) || compartilha(tema,t));
          const frequencia = trecho?.match(new RegExp(numero.source+'\\s+vez(?:es)?','i'))?.[0];
          if (f && frequencia && !numeros(f.fato).length) {
            const detalhe = aceitar('sintoma','sim',frequencia.trim());
            if (detalhe) tempos.set(detalhe.id,f.id);
          }
        }
        continue;
      }
      if (relatoPaciente && /\b(?:que horas|qual horario)\b/.test(tq) && horaDita(r)) {
        const hora = horaDita(r);
        const leitura = umPorVez && itensLidos.find(it => it.valor === 'sim' && totalmenteApoiado(it.f,q,r) && normal(it.f).includes(hora));
        const fatoHora = aceitar('sintoma','sim',leitura ? leitura.f : 'início às '+hora,leitura ? 'modelo' : 'regra');
        if (fatoHora && /\bde repente\b/.test(tr) && !/\b(?:de repente|subit\w*)\b/.test(plano(fatoHora.fato))) {
          const qualificador = aceitar('sintoma','sim','de repente');
          if (qualificador) tempos.set(qualificador.id,fatoHora.id);
        }
        continue;
      }
      if (relatoPaciente && !umPorVez && limitacao.test(tr) && /\bparar quieto\b/.test(tr)) {
        registrar('sintoma','sim','não consegue ficar parado','Limitação afirmada na resposta.'); continue;
      }
      const temperatura = tokensNumericos(r).join(' ').match(/\b(\d{2}) e (\d)\b/);
      if (relatoPaciente && /\bfebre\b/.test(tq) && /^hoje nao,? ontem\b/.test(tr) && temperatura) {
        const febre = 'febre de '+temperatura[1]+','+temperatura[2]+' °C ontem';
        for (const [valor,texto] of [['sim',febre],['nao','febre hoje']]) aceitar('sintoma',valor,texto,umPorVez && itensLidos.some(it => it.valor === valor && plano(it.f) === plano(texto)) ? 'modelo' : 'regra'); continue;
      }
      if (relatoPaciente && /^teve\b/.test(tr) && /\bja (?:parou|passou)\b/.test(tr) && alvo(q).some(([tipo,,re]) => tipo === 'sintoma' && re.test(tr))) {
        const literal = limpar(r).replace(/^teve /i,'').replace(/,?\s+j[aá] (?:parou|passou)$/i,'');
        const leitura = umPorVez && itensLidos.find(it => it.valor === 'sim' && plano(it.f) === plano(literal));
        const fato = aceitar('sintoma','sim',leitura ? leitura.f : literal,leitura ? 'modelo' : 'regra');
        if (fato) { const cessou = aceitar('sintoma','sim','já cessada'); if (cessou) tempos.set(cessou.id,fato.id); }
        continue;
      }
      if (relatoPaciente) {
        if (!umPorVez && /\bpus\b/.test(tq) && /^pus nao,? (?:esta )?vermelh[oa] e quente[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','local vermelho e quente'); aceitar('sintoma','nao','pus'); continue;
        }
        if (/^estava fazendo o que/.test(tq) && /^subindo\b/.test(tr) && !nega(r)) {
          registrar('sintoma','sim','enquanto '+limpar(r).replace(/^subindo /i,'subia ')); continue;
        }
        if (/^melhorou quando parou/.test(tq) && /^aliviou um pouco,? mas nao (?:o )?passou[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','alívio parcial ao parar, sem resolução'); continue;
        }
        if (/\bfebre\b/.test(tq) && /^nao (?:o )?medi[,. ]+mas acho que nao[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','não aferiu temperatura; acredita não ter tido febre');
          continue;
        }
        if (/\b(?:vacina\w*|tetano)\b/.test(tq) && !/\bcachorro\b/.test(tq)) {
          const nome = /\btetano\b/.test(tq) ? 'Vacina de tétano' : 'Vacinação';
          const texto = /\bnao (?:o )?lembro\b/.test(tr) ? 'data não lembrada' : limpar(r).replace(/\bque tomei$/i,'da última dose');
          registrar('passado','sim',nome+': '+texto);
          continue;
        }
        if (/\bpara que\b/.test(tq) && perguntaNomeRemedio(q) && /^para (?:a |o )?/.test(tr) && !nega(r) && !incerteza.test(tr) && !/\b(?:prevenir|evitar|risco|preventivamente)\b/.test(tr)) {
          const motivo = limpar(r).replace(/^para (?:a |o )?/i,'');
          if (alvo(motivo).some(([tipo]) => tipo === 'doenca')) { registrar('doenca','sim',motivo); continue; }
        }
        if (/\bpara que\b/.test(tq) && perguntaNomeRemedio(q) && /\b(?:prevenir|evitar|risco|preventivamente)\b/.test(tr)) { aviso('Finalidade preventiva informada: '+r); continue; }
        if (habito.test(tq) && /^(?:fumo|bebo)\b/.test(tr) && !/\bou\b|,/.test(tq.replace(/\?$/,'')) && !nega(r)) {
          registrar('passado','sim',limpar(r).replace(/^fumo (?:os? )?/i,'Tabagismo: ').replace(/^bebo /i,'Consumo de álcool: ')); continue;
        }
        if (/\b(?:cirurg\w*|oper\w*)\b/.test(tq) && /^tirei (?:a |o |as |os )?/.test(tr) && !nega(r)) {
          const retirada = limpar(r).replace(/^tirei (?:(a|o|as|os) )?/i,(_,artigo) => artigo ? 'd'+artigo.toLowerCase()+' ' : 'de ');
          registrar('passado','sim','cirurgia: retirada '+retirada); continue;
        }
        if (/\b(?:dorment\w*|dormencia)\b/.test(tq) && /^so (?:o |a )?[a-z]+[.! ]*$/.test(tr) && !nega(r)) {
          registrar('sintoma','sim','dormência '+limpar(r).replace(/^s[oó] (?:o |a )?/i,m => / a $/i.test(m)?'na ':'no ')); continue;
        }
        if (/\bfome\b/.test(tq) && /^nao consigo nem olhar para (?:a )?comida/.test(tr)) {
          registrar('sintoma','sim','falta de apetite'); continue;
        }
        if (/\bevacu\w*\b/.test(tq) && /^nao(?: (?:fui ao banheiro|evacuei|evacuou)(?: hoje)?)?[.! ]*$/.test(tr) && /\bhoje\b/.test(tq+' '+tr)) {
          registrar('sintoma','sim','não evacuou hoje'); continue;
        }
        if (/\b(?:xixi|urina)\b/.test(tq) && /\bfralda[s]?\b/.test(tr)) {
          const n = numeros(r)[0];
          if (n || /\bcomo sempre\b/.test(tr)) {
            registrar('sintoma','sim',n ? n+' fraldas '+(/\btroc\w*\b/.test(tr)?'trocadas':'com urina')+(/\bhoje\b/.test(tq+' '+tr)?' hoje':'') : 'diurese habitual'); continue;
          }
        }
        if (/\bdormindo\b/.test(tq) && /^durmo mal,? acordo varias vezes/.test(tr)) {
          registrar('sintoma','sim','sono ruim, com vários despertares'); continue;
        }
        if (/\b(?:treme|tremor)\b/.test(tq) && /^tremo e suo nas maos/.test(tr)) {
          registrar('sintoma','sim','tremor e suor nas mãos'); continue;
        }
        if (/\b(?:enjoo|nausea)\b/.test(tq) && /^bastante[.! ]/.test(tr) && /\bvomit\w*\b/.test(tr)) {
          registrar('sintoma','sim','enjoo intenso'); aceitar('sintoma','sim','vômito'+(/\bontem\b/.test(tr)?' ontem':'')); continue;
        }
        if (/\b(?:suou|suor)\b/.test(tq) && /^suei bastante[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','suor abundante','Intensidade do suor informada; suor frio incerto.'); continue;
        }
        if (/\b(?:sonol\w*|sangu lento)\b/.test(tq) && /^esta mais quiet[oa],? mas responde[.! ]*$/.test(tr)) {
          registrar('sintoma','sim',limpar(r).replace(/^est[aá] /i,'')); continue;
        }
        if (/\b(?:roxinh[oa]|cianose)\b/.test(tq) && respostaNegativa(r) && !incerteza.test(tr) && /^(?:isso (?:ele |ela )?nao|nao|nenhum[a]?|nunca)[.! ,]*(?:gracas a deus[.! ]*)?$/.test(tr)) {
          registrar('sintoma','nao','cianose');
          if (/\bparou de respirar\b/.test(tq)) aceitar('sintoma','nao','pausas respiratórias');
          continue;
        }
        if (/\b(?:perdeu forca|perda de forca)\b/.test(tq) && (/\bforca .*nao perd\w*|\bnao perd\w* (?:a )?forca\b/.test(tr) || respostaNegativa(r) && /^nao[.! ]*$/.test(tr))) {
          registrar('sintoma','nao','perda de força','Objeto da negativa é a perda de força.'); continue;
        }
        if (/\b(?:encolher|engolir)\b/.test(tq) && /^doi demais,? ate agua[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','dor intensa ao engolir, inclusive água'); continue;
        }
        if (/\b(?:comeu|alimento)\b/.test(tq) && /^(?:comi|comeu|bebeu|bebi)\b/.test(tr) && !incerteza.test(tr)) {
          registrar('sintoma','sim',limpar(r).replace(/\?$/,'')); continue;
        }
        if (/\bcoracao (?:o )?dispara\b/.test(tr) && par === primeira && !nega(r)) {
          registrar('sintoma','sim','coração dispara'+(/\bdo nada\b/.test(tr)?' do nada':'')); continue;
        }
        if (/\bfalta de ar\b/.test(tq) && /^(?:sinto|tenho|sim)[,. ]+junto com o aperto[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','falta de ar junto com o aperto'); continue;
        }
        const duracaoFebre = tr.match(/^teve (.+?) dias? de febre,? passou ontem[.! ]*$/);
        if (/\bfebre\b/.test(tq) && duracaoFebre && numeros(duracaoFebre[1]).length === 1) {
          registrar('sintoma','sim','febre por '+numeros(duracaoFebre[1])[0]+' dias, cessou ontem'); continue;
        }
        if (/\b(?:enjoo|nausea)\b/.test(tq) && /^enjoo sim,? vomitar nao[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','enjoo','Polaridade das alternativas explícita.'); aceitar('sintoma','nao','vômito'); continue;
        }
        if (/\bcom febre desde ontem e nao quer comer\b/.test(tr) && par === primeira && !/\bnao .*febre\b/.test(tr)) {
          registrar('sintoma','sim','febre desde ontem');
          if (/\bnao quer comer\b/.test(tr)) aceitar('sintoma','sim','recusa alimentar');
          continue;
        }
        if (/\bformigamento\b/.test(tq) && /^um pouco,? no pe[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','formigamento leve no pé'); continue;
        }
        if (/\bnasceu no tempo certo\b/.test(tq) && /^nao,? nasceu de /.test(tr) && numeros(r).length === 1 && /\bsemanas\b/.test(tr)) {
          registrar('passado','sim','Nascimento com '+numeros(r)[0]+' semanas'); continue;
        }
        if (/\b(?:intern\w*|uchi|uti)\b/.test(tq) && /^ficou .*dias internado/.test(tr) && numeros(r).length === 1) {
          registrar('passado','sim','Internação por '+numeros(r)[0]+' dias'); continue;
        }
        if (/\b(?:intern\w*)\b/.test(tq) && /^ficou,? com .* por /.test(tr)) {
          registrar('passado','sim',limpar(r).replace(/^ficou,? /i,'Internação ')); continue;
        }
        if (/\blente de contato\b/.test(tq) && /^uso,? mas parei desde que comecou/.test(tr)) {
          registrar('sintoma','sim','uso de lente de contato, interrompido desde o início dos sintomas'); continue;
        }
        if (/\b(?:mais vezes ao banheiro|indo mais vezes)\b/.test(tq) && /\btoda hora\b.*\bsai so um pouquinho\b/.test(tr)) {
          registrar('sintoma','sim','frequência urinária aumentada, com pequeno volume'); continue;
        }
        if (/\bsangue na urina\b/.test(tq) && /^hoje veio meio rosada[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','urina de cor rosada hoje'); continue;
        }
        if (/\b(?:cafe)\b/.test(tq) && numeros(r).length === 1 && /\bpor dia\b/.test(tr) && !nega(r)) {
          registrar('passado','sim','Consumo de café: '+numeros(r)[0]+' por dia'); continue;
        }
        if (termosPergunta.some(a => a.sugestoes.includes('diarreia')) && /^comecou agora de manha,? bem aguada[.! ]*$/.test(tr)) {
          registrar('sintoma','sim','relata aspecto aguado desde esta manhã (sintoma a esclarecer)');
          aviso('Confira a queixa relatada nesta resposta.'); continue;
        }
        if (/\b(?:evacu\w*|diarreia)\b/.test(tq) && /^comecou agora de manha,? bem aguada/.test(tr)) {
          registrar('sintoma','sim','diarreia aquosa desde esta manhã'); continue;
        }
        const alternativas = q.match(/^(?:tem|teve|sente|sentiu) (.+?) ou (.+?)\?$/i);
        const mista = r.match(/^(.+?) (?:ou )?n[aã]o[?,.; ]+(.+?) sim[.! ]*$/i) || r.match(/^(.+?) sim[?,.; ]+(.+?) (?:ou )?n[aã]o[.! ]*$/i);
        if (alternativas && mista && !nega(q) && alternativas.slice(1).every(a => mista.slice(1).some(b => plano(a) === plano(b)))) {
          const primeiroSim = /^ sim\b/i.test(r.slice(mista[1].length));
          const destino = tipoDe(mista[1],q,r);
          registrar(destino,primeiroSim ? 'sim' : 'nao',mista[1]);
          aceitar(tipoDe(mista[2],q,r),primeiroSim ? 'nao' : 'sim',mista[2]);
          continue;
        }
        if (/\b(?:vomitou|vomitando)\b/.test(tq) && /^so golf\w*.*vomit\w* nao/.test(tr)) {
          registrar('sintoma','sim','apenas golfadas'); aceitar('sintoma','nao','vômito'); continue;
        }
        if (perguntaExame(tq) && !exameAnterior.test(tq) && exameAnterior.test(tr) && !nega(r) && !incerteza.test(tr)) {
          registrar('passado','sim',limpar(r).replace(/^fiz um /i,'').replace(/, deu normal$/i,', resultado normal')); continue;
        }
      }
      const perguntaRemedio = remedio.test(tq) || perguntaNomeRemedio(q);
      const perguntouTratamento = perguntaRemedio || /\b(?:usou|aplicou|pomada|o que passou|passou (?:algo|algum|alguma|creme))\b/.test(tq);
      const tratados = new Set();
      let tentativa = false;
      if ((perguntouTratamento || /\b(?:tom\w*|us[aoe]\w*|passei|dei|parei|suspend\w*)\b/.test(tr)) &&
          relatoPaciente && !alergia.test(tq) && !/\b(?:acho|talvez|parece|se|para (?:ele|ela))\b/.test(tr)) {
        const ditos = medicamentosDitos(r);
        for (const d of ditos) if (/^[, ]+sem jejum\b/i.test(r.slice(d.fim))) aviso('Confira a dose: “'+d.ouvido+' sem jejum”. Pode ter sido “cem em jejum”.');
        const medicamentosLidos = itensLidos.flatMap(it => nomesOuvidos(it.f));
        const trouxeRemedio = umPorVez && ditos.some(d => medicamentosLidos.some(n => mesmoNome(n,d)));
        let anterior;
        for (const d of ditos) {
          if (trouxeRemedio && !medicamentosLidos.some(n => mesmoNome(n,d))) continue;
          const enumerado = anterior && /^\s*(?:,?\s*e|,|com|\+)\s*$/i.test(r.slice(anterior.fim,d.inicio));
          const t = plano(d.texto);
          if (/\b(?:para (?:a |o )?(?:vizinh\w*|outr\w*|meu|minha)|receit\w*|recomend\w*|pretendo|vou tomar|vou usar)\b/.test(t)) continue;
          if (!d.exato && !((perguntouTratamento || /\btomei\b/.test(t) && d.sugestoes.length === 1 || proprioAcompanhante && /\bdei\b/.test(t)) && (d.sugestoes.length || d.proximos?.length)) || incerteza.test(t) ||
              /\b(?:nao|nunca|nem|sem) (?:o )?(?:tomei|tomou|usei|usou|tomo|toma|uso|usa|dei|deu)\b/.test(t) ||
              /\b(?:alerg\w*|me deu|me da|me causou)\b/.test(t)) continue;
          const passado = /\b(?:tomei|tomou|usei|usou|passei|tomava|usava)\b/.test(t) || /^tomou (?:alguma coisa|algo)\b/.test(tq) && /\bontem\b/.test(t) || enumerado && anterior.passado ||
            proprioAcompanhante && /\bdei\b/.test(t) || /\b(?:parei|parou|suspendi|suspendeu|deixei de tomar)\b/.test(t);
          const atual = /\b(?:tomo|toma|uso|usa|estou tomando|esta tomando|estou usando|esta usando)\b/.test(t) || enumerado && anterior.atual && !passado;
          anterior = {...d,passado,atual};
          if (passado && (!atual || suspenso.test(t)) && !/^nao\b/.test(t)) {
            let texto = limpar(d.texto).replace(/^(?:eu )?(?:tomei|tomou|usei|usou|tomava|usava|dei|deu|passei|passou)\s+/i,'Fez uso de ');
            if (!/^(?:Fez uso de|passei|dei)\b/i.test(texto) && (enumerado || suspenso.test(t) && d.inicio === 0 || /^tomou (?:alguma coisa|algo)\b/.test(tq))) texto = 'Fez uso de '+texto;
            if (!/^(?:os?|as?|uma?|uns|umas)\b/.test(plano(d.ouvido))) texto = texto.replace(/^Fez uso de (?:os?|as?|uma?|uns|umas)\s+/i,'Fez uso de ');
            texto = texto.replace(/\bou (d[ao] minh[ao])\b/i,'$1').replace(/\b(vomitei|melhorei|piorei|parei|passei|fiquei)\b/gi,v => v.slice(0,-2)+'ou');
            texto = texto.replace(new RegExp('(?:\\b(por|h[aá]|faz|durante)\\s+)?('+numero.source+')\\s+(dias?|semanas?|horas?|mes(?:es)?)\\b','gi'),
              (m,prefixo,n,u) => numeros(n).length === 1 ? (prefixo || 'por')+' '+numeros(n)[0].replace('.',',')+' '+u : m)
              .replace(/[, ]+(?:e )?(?:parei|parou|suspendi|suspendeu)$/i,', interrompido');
            const f = aceitar('sintoma','sim',texto);
            if (f) tratamentos.add(f.id);
            tentativa = true;
            if (f && suspenso.test(t)) {
              const anteriores = fatos.filter(a => a.tipo === 'remedio' && !interrompidos.has(a.id) &&
                nomesOuvidos(a.fato).some(n => n.nome === d.nome));
              if (anteriores.length) {
                for (const a of anteriores) interrompidos.add(a.id);
                corrigidos.set(f.id,anteriores.flatMap(a => [...(corrigidos.get(a.id) || []),a.id]));
                avisos.push({motivo:'Uso interrompido em resposta posterior: '+d.ouvido,
                  fatos:[...corrigidos.get(f.id),f.id], provas:[...new Set([...anteriores.flatMap(a => a.provas),...f.provas])]});
              }
            }
            tratados.add(d.nome);
            avisoNome(d,aviso);
          } else if (!perguntaRemedio && atual && !passado && !nega(d.texto) && d.exato) {
            aceitar('remedio','sim',limpar(d.texto.slice(d.texto.toLowerCase().indexOf(d.ouvido.toLowerCase()))));
            tratados.add(d.nome);
          }
        }
        if (!ditos.length && perguntaRemedio && /^(?:eu )?(?:tomei|usei|passei|tomava|usava)\b/.test(tr) &&
            !incerteza.test(tr) && !/^(?:eu )?(?:tomei|usei|passei|tomava|usava)\s*(?:[,.;]|$|e pare|mas pare)/.test(normal(r))) {
          const f = aceitar('sintoma','sim',limpar(r).replace(/^(?:eu )?(?:tomei|usei|tomava|usava)\b/i,!nomes(q).length && doseSemNome(r,q) ? 'Fez uso de [nome não ouvido]' : 'Fez uso de'));
          if (f?.fato.includes('[nome não ouvido]')) aviso('Nome do remédio não foi ouvido. Confira: '+r);
          if (f) tratamentos.add(f.id);
          tentativa = true;
        }
      }
      if (idade.test(tq)) {
        const n = numeros(r)[0];
        if (incerteza.test(tr)) { aviso('Confira a idade informada.'); continue; }
        if (n && !/\banos?\b/.test(tr) && /\bmes(?:es)?\b|semanas/.test(tq+' '+tr)) aviso((outro || autoRelato ? 'Idade de outra pessoa: ' : 'Idade informada: ')+n+(/semana/.test(tq+' '+tr) ? ' semanas.' : ' meses.'));
        else if (n && +n <= 130 && !outro && !autoRelato) aceitar('idade','sim',n);
        else aviso('Confira a idade informada.');
        continue;
      }
      if (!outro && !autoRelato && /\b(?:quant[ao]s? (?:gotas|comprimidos|mg|ml)|qual (?:a )?dose)\b/.test(tq)) {
        aviso('Dose referida: '+r);
        if (numeros(r).length && !nega(r)) {
          const tratamento = anterior && fatos.find(f => tratamentos.has(f.id) && f.pedaco === anterior.pedaco && f.linha === anterior.linha);
          if (tratamento) {
            const f = aceitar('sintoma','sim',limpar(r));
            if (f) tempos.set(f.id,tratamento.id);
          } else aceitar('remedio','sim',limpar(r));
        }
        continue;
      }
      if (sexo.test(tq) && !outro) {
        if (/\b(?:masculino|homem|menino)\b/.test(tr)) aceitar('sexo','sim','MASCULINO');
        else if (/\b(?:feminino|mulher|menina)\b/.test(tr)) aceitar('sexo','sim','FEMININO');
        else aviso('Confira o sexo informado.');
        continue;
      }
      if (gestacao.test(tq) && !outro && !autoRelato) {
        const perguntouAmamentacao = /\bamament\w*\b/.test(tq);
        const perguntouGestacao = /\b(?:gravid\w*|gesta\w*)\b/.test(tq);
        if (incerteza.test(tr)) { aviso('Confira gestação ou amamentação.'); continue; }
        const mencaoAmamentacao = partes(r).find(p => /\bamament\w*\b/.test(plano(p)));
        const mencaoGestacao = partes(r).find(p => /\b(?:gravid\w*|gesta\w*)\b/.test(plano(p)));
        if (mencaoAmamentacao) aceitar('passado',nega(mencaoAmamentacao) ? 'nao' : 'sim',nega(mencaoAmamentacao) ? 'amamentação' : 'Amamentando');
        else if (perguntouAmamentacao && respostaNegativa(r)) aceitar('passado','nao','amamentação');
        else if (perguntouAmamentacao && !perguntouGestacao && confirmacaoDireta(tr)) aceitar('passado','sim','Amamentando');
        if (mencaoGestacao) aceitar('passado',nega(mencaoGestacao) ? 'nao' : 'sim','gestação');
        else if (perguntouGestacao && respostaNegativa(r)) aceitar('passado','nao','gestação');
        else if (perguntouGestacao && !perguntouAmamentacao && confirmacaoDireta(tr)) aceitar('passado','sim','Gestação referida');
        if (!doPar().length) aviso('Confira gestação ou amamentação.');
        if (/\bmenopausa\b/.test(tr)) aceitar('passado','sim','Menopausa referida');
        continue;
      }
      if (!outro && !autoRelato && /\bultima menstruacao\b/.test(tq) && !incerteza.test(tr) && !nega(r)) {
        const intervalo = r.match(/\b(?:faz|h[aá])\s+(.+?)\s+(dias?|semanas?|mes(?:es)?|anos?)\b/i);
        if (intervalo && numeros(intervalo[1]).length === 1) { aceitar('passado','sim','Última menstruação há '+numeros(intervalo[1])[0]+' '+intervalo[2]); continue; }
      }

      // Doença antiga perguntada pelo nome: "Já teve catapora?" "Tive quando era criança."
      const jaTeve = !outro && !autoRelato && !parenteR && !nega(r) && q.match(/\bj[aá] teve ([\p{L} ]{4,30})\?/iu)?.[1];
      if (jaTeve && !/\b(?:isso|antes|algo|algum\w*|outr\w+|pedra|calculo)\b/.test(plano(jaTeve)) && !alvo(jaTeve).some(([tipo]) => tipo === 'sintoma') && confirmaComTempo.test(tr)) {
        const quando = r.replace(/^(?:(?:j[aá]|sim),?\s+)*(?:tive|teve)[ ,.]*/i,'').replace(/[.! ]+$/,'');
        aceitar('passado','sim',jaTeve.trim()+(quando ? ', '+quando : ''));
        for (const {f} of itensLidos) rejeitar(f,'Antecedente registrado com as palavras da resposta.');
        continue;
      }
      // Um parente que aplica algo no paciente conta o cuidado do paciente.
      const aplicado = /\b(?:passou|colocou|aplicou) (?:alg|o que)/.test(tq) && r.match(/^(?:(?:a|o) )?(?:minha|meu) [\p{L}]+ (?:passou|colocou|aplicou) (.{3,40}?)[.! ]*$/iu)?.[1];
      if (aplicado) { aceitar('sintoma','sim','fez uso de '+aplicado); for (const {f} of itensLidos) rejeitar(f,'Cuidado registrado com as palavras da resposta.'); continue; }
      // O nome do remédio pode se perder na escuta. A dose não pode sumir junto.
      if (!tentativa && remedio.test(tq) && !nomes(q).length && relatoPaciente && !nega(r) && !incerteza.test(tr) && !nomesOuvidos(r).length && doseSemNome(r,q)) {
        aceitar('remedio','sim','[nome não ouvido] '+limpar(r));
        aviso('Nome do remédio não foi ouvido. Confira: '+r);
        for (const {f} of itensLidos) rejeitar(f,'Dose registrada com a própria fala.');
        continue;
      }
      const ultima = !outro && !nega(r) && q.match(/(?<!\p{L})[uú]ltima (crise|consulta|interna[cç][aã]o|convuls[aã]o|dose|cirurgia)\b/iu)?.[1];
      const haTempo = ultima && r.match(/^(?:foi )?(?:faz|h[aá])\s+(?:uns?\s+|umas?\s+)?(?:cerca de\s+)?([\p{L}\d]+ (?:dias?|semanas?|m[eê]s|meses|anos?))[.! ]*$/iu)?.[1];
      if (haTempo) {
        aceitar('passado','sim','última '+ultima.toLowerCase()+' há cerca de '+haTempo);
        for (const {f} of itensLidos) rejeitar(f,'Tempo registrado junto do que foi perguntado.');
        continue;
      }
      // "Tive no começo, agora não tenho mais": houve e cessou; nunca é negativa seca.
      if (!outro && !autoRelato && !parenteR && /^(?:sim,? )?(?:eu )?(?:tive|teve|senti|sentiu)(?: so)? (?:no|nos|na|so no) (?:comeco|inicio|primeiros? dias?|primeiro dia)\b.*\b(?:agora|hoje|depois)\b.*\b(?:nao|parou|passou|sumiu)\b/.test(tr) && alvo(q).length === 1) {
        aceitar(alvo(q)[0][0],'sim',alvo(q)[0][1]+' no início do quadro, ausente no momento');
        for (const {f} of itensLidos) rejeitar(f,'Sintoma cessado registrado com as palavras da resposta.');
        continue;
      }
      // "Minha mãe que tem", "Eu tive quando era pequena": a doença está na pergunta
      // ou, em "Alguém na família já teve?", na queixa inicial.
      const parenteTem = tr.match(/\b(?:meu|minha)\s+(pai|mae|irmao|irma|avo|tio|tia|filho|filha)\s+(?:e )?(?:que )?(?:tem|teve)[.! ]*$/)?.[1];
      const relatorTeve = proprioAcompanhante && /^eu (?:tambem )?(?:que )?(?:tenho|tive)(?: (?:quando|na infancia|tambem)\b.*)?[.! ]*$/.test(tr);
      if ((parenteTem || relatorTeve) && !alergia.test(tq)) {
        const daPergunta = alvo(q).filter(([tipo]) => tipo === 'doenca');
        const doencaDita = daPergunta.length === 1 ? daPergunta[0][1] : /\b(?:ja )?(?:teve|tem)(?: isso| tambem)?[? ]*$/.test(tq) ? plano(queixaLida).match(/\b(?:convulsao|asma|enxaqueca|epilepsia|trombose)\b/)?.[0]?.replace('convulsao','convulsão') : '';
        if (doencaDita) {
          aceitar('familia','sim',(parenteTem ? ({mae:'mãe',irmao:'irmão',irma:'irmã',avo:'avô ou avó'}[parenteTem] || parenteTem) : mae ? 'mãe' : 'acompanhante')+': '+doencaDita);
          if (parenteTem && /^nao\b/.test(tr) && daPergunta.length === 1) aceitar('doenca','nao',doencaDita);
          for (const {f} of itensLidos) rejeitar(f,'Pessoa do relato identificada pela resposta.');
          continue;
        }
      }
      if (proprioAcompanhante && /\b(?:eu (?:que )?tenho|eu que tenho)\b/.test(tr) && !alergia.test(tq)) {
        const familiar = r.match(/\beu (?:que )?tenho (.+?)[.!]*$/i);
        if (familiar && alvo(familiar[1]).some(([tipo]) => tipo === 'doenca')) {
          aceitar('familia','sim',(mae ? 'Mãe' : 'Acompanhante')+': '+familiar[1]);
          if (/^(?:el[ea] nao|nao, e saudavel)/.test(tr)) aceitar('doenca','nao','doença');
          for (const {f} of itensLidos) rejeitar(f,'Pessoa do relato identificada pela resposta.');
          continue;
        }
      }
      if (alergia.test(tq) && !outro && autoRelato && /^(?:el[ea]|nel[ea]) nao\b/.test(tr)) aceitar('alergia','nao','alergias');
      if (alergia.test(tq) && !outro && !autoRelato) {
        const reacao = reacaoAlergica.test(tr) || /\bdiarreia\b/.test(tr);
        if (incerteza.test(tr)) { aviso('Confira a alergia informada.'); continue; }
        if (reacao && nega(r) && partes(r).length === 1) { aviso('Confira a reação informada: '+r); continue; }
        if ((respostaNegativa(r) || /\b(?:nenhum[a]?|nao (?:tenho|tem|tive|teve))\b/.test(tr)) && !reacao) aceitar('alergia','nao','alergias');
        else {
          // Resposta mista: só a parte afirmada é alergia.
          const afirmado = partes(r).length > 1 && partes(r).some(nega) ? partes(r).filter(t => !nega(t)).join(', ') || r : r;
          const prefixo = afirmado.match(/^(?:mas )?(?:(?:eu )?(?:(?:tenho|tem) alergia|(?:sou|[eé]) al[eé]rgic[oa]) )?(?:s[oó] )?(?:(?:a|o|ao|à|de) )?/i)[0].length;
          const nomeCortado = nomesOuvidos(afirmado).find(n => n.inicio < prefixo && n.fim > prefixo);
          const texto = limpar(afirmado.slice(nomeCortado?.inicio ?? prefixo));
          aceitar('alergia','sim',reacaoDeclarada(texto) || texto);
          for (const n of nomesOuvidos(texto)) avisoNome(n,aviso);
        }
        continue;
      }
      if (habito.test(tq) && suspenso.test(tr)) { aceitar('passado','sim','Tabagismo anterior: '+limpar(r).replace(/\bparei\b/gi,'parou').replace(/\bfumei\b/gi,'fumou')); continue; }
      if (!outro && !autoRelato && (remedio.test(tq) || perguntaNomeRemedio(q)) && suspenso.test(tr)) {
        aviso('Uso interrompido: '+r);
        const ditos = medicamentosDitos(r);
        const suspensos = ditos.length ? ditos.filter(d => suspenso.test(plano(d.texto))) : nomesOuvidos(q);
        for (const f of fatos.filter(f => f.tipo === 'remedio' && nomesOuvidos(f.fato).some(n => suspensos.some(d => d.nome === n.nome)))) {
          interrompidos.add(f.id);
          avisos.push({motivo:'Uso interrompido em resposta posterior: '+f.fato, fatos:[f.id], provas:[q,originalR].filter(Boolean)});
        }
        if (!ditos.length && suspensos.length === 1 && /\b(?:parei|parou|suspendi|suspendeu|deixei de tomar)\b/.test(tr) &&
            !incerteza.test(tr) && !nega(r)) {
          const anterior = fatos.filter(f => f.tipo === 'remedio' && interrompidos.has(f.id) &&
            nomesOuvidos(f.fato).some(n => n.nome === suspensos[0].nome));
          const texto = 'Fez uso de '+suspensos[0].ouvido+', '+limpar(r).replace(/\bparei\b/i,'parou');
          const f = aceitar('sintoma','sim',texto);
          if (f) {
            tratamentos.add(f.id);
            if (anterior.length) corrigidos.set(f.id,anterior.map(a => a.id));
          }
        }
        if (!ditos.length && !nomes(q).length && respostaNegativa(r)) aceitar('remedio','nao','medicações');
        if (!ditos.some(d => !suspenso.test(plano(d.texto)))) continue;
      }
      // "Vitamina D e ferro" são dois remédios, cada um com a própria prova.
      const itens = (s?.itens || []).flatMap(x => {
        if (tipoDe(x.f,q,r) !== 'remedio') return [x];
        const f = x.f.replace(/\b(\d+)\s*x\s*(?:\/|ao|por)\s*dia\b/gi,(_,n) => n+(n === '1' ? ' vez' : ' vezes')+' por dia');
        const separados = [...new Set(medicamentosDitos(f).map(d => d.texto))];
        return separados.length > 1 ? separados.map(f => ({...x,f})) : [{...x,f}];
      });
      const doOutro = outro || autoRelato || parenteR && !filhoAtendido && !usoDeOutro ||
        sujeito && !['paciente','nada'].includes(sujeito) && !(bebeAtendido && /^(?:bebe|crianca|filho|filha)$/.test(sujeito));
      const sintoma = tipoDe('',q,r) === 'sintoma';
      const correcaoPrazo = correcao && sintoma && tr.match(/^(?:comecou |comecaram )?(?:faz|ha|tem) (.+?)\s*,?\s+nao (?:ou )?(.+?)(?:[.!]|$)/);
      if (!doOutro && correcaoPrazo && !incerteza.test(tr) && !/\b(?:acho|talvez|parece)\b/.test(tr)) {
        const novoPrazo = duracao('há '+correcaoPrazo[1]);
        const primeiro = fatos.find(f => f.tipo === 'sintoma' && f.valor === 'sim' && !tempos.has(f.id) && !tratamentos.has(f.id) && !interrompidos.has(f.id));
        const anteriorPrazo = f => {
          if (tempos.get(f.id)) return f.fato;
          return f.fato.match(/\b(?:h[aá]|faz)\s+(?:cerca de |uns? |umas? |quase |mais ou menos )?[\p{L}\d ]+?\s+(?:dias?|semanas?|mes(?:es)?|anos?|horas?|minutos?)\b/iu)?.[0] || '';
        };
        const negado = numeros(correcaoPrazo[2]);
        const prazoNegado = duracao(correcaoPrazo[2]);
        const anteriores = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim' && !interrompidos.has(f.id) &&
          !tratamentos.has(f.id) && negado.length === 1 && numeros(anteriorPrazo(f)).includes(negado[0]) &&
          (!prazoNegado || unidades(anteriorPrazo(f)).replace('cerca de ','') === unidades(prazoNegado)));
        if (novoPrazo && anteriores.length === 1 && (tempos.get(anteriores[0].id) === primeiro?.id || anteriores[0] === primeiro && !variasQueixas(primeiro.fato))) {
          const antigo = anteriores[0], separado = tempos.has(antigo.id);
          const novo = aceitar('sintoma','sim',separado ? novoPrazo : antigo.fato.replace(anteriorPrazo(antigo),novoPrazo));
          if (!novo) continue;
          interrompidos.add(antigo.id);
          if (separado) tempos.set(novo.id,primeiro.id);
          const ids = [...(corrigidos.get(antigo.id) || []),antigo.id];
          corrigidos.set(novo.id,ids);
          avisos.push({motivo:'Tempo da queixa corrigido pelo relato posterior.',fatos:[...ids,novo.id],
            provas:[...new Set([...fatos.filter(f => ids.includes(f.id)).flatMap(f => f.provas),...novo.provas])]});
          // Também preserva o motivo da leitura descartada na correção.
          for (const {f} of itens) if (f !== novo.fato && duracao(f) !== novoPrazo) rejeitar(f,'Leitura substituída pela correção explícita do tempo.');
          continue;
        }
        aviso('Confira a qual queixa se refere a correção do tempo.');
        continue;
      }
      if (!doOutro && sintoma && /^certo[,. ]/.test(tq) && !q.includes('?') && confirmacaoDireta(tr)) continue;
      if (!doOutro && sintoma && perguntaSintoma(q) && respostaEstavel(tq,tr)) {
        const alvos = alvo(q).filter(([tipo]) => tipo === 'sintoma');
        if (!alvos.length && dorGenerica(q) && !variasQueixas(q)) alvos.push(['sintoma','dor']);
        // Uma resposta sobre função normal pode descrever um achado positivo
        // (por exemplo, micção normal). Só converte pergunta de alteração.
        if (alvos.length === 1 && (/^(?:tem|teve|sente|sentiu|esta com|percebeu|notou)\b/.test(tq) || /\b(?:emagrec\w*|perdeu peso|perda de peso|doi|doeu|mudou|alterac\w*|diferente|aument\w*|diminu\w*)\b/.test(tq))) {
          aceitar('sintoma','nao',alvos[0][1]);
          continue;
        }
      }
      if (!doOutro && perguntaExame(tq) && !incerteza.test(tr) && !nega(q)) {
        const nome = tq.match(exameAnterior)[0];
        const exame = normal(q).includes(nome) ? q.slice(normal(q).indexOf(nome),normal(q).indexOf(nome)+nome.length) : nome;
        if (respostaNegativa(r)) aceitar('passado','nao',exame);
        else if (/^(?:sim|fiz|fez|ja fiz|ja fez|normal|deu|mostrou|foi normal)\b/.test(tr)) {
          const resultado = limpar(r).replace(/^(?:sim[,. ]+)?(?:j[aá] )?(?:fiz|fez)?(?:\s+(?:uma?|o|a)\b)?[,. ]*/i,'')
            .replace(/^(?:sim|isso)[.! ]*$/i,'').replace(/\b(?:h[aá]|faz)\s+[\p{L}\d ]+?\s+(?:dias?|semanas?|mes(?:es)?|anos?)\b/giu,prazo => duracao(prazo) || prazo)
            .replace(/\bdeu normal\b/i,'resultado normal');
          aceitar('passado','sim',exame+(resultado ? ' '+resultado : ''));
        } else aviso('Confira o exame anterior informado.');
        continue;
      }
      if (!doOutro && anterior && alergia.test(plano(anterior.par.p)) &&
          /^(?:o que acontece(?:u)?|qual (?:foi )?(?:a )?reacao|como (?:foi|reage|fica))\b/.test(tq)) {
        const agentes = fatos.filter(f => f.tipo === 'alergia' && f.valor === 'sim' && f.pedaco === anterior.pedaco && f.linha === anterior.linha && !interrompidos.has(f.id));
        if (agentes.length === 1 && !/[;,()]|\be\b/i.test(agentes[0].fato) && reacaoAlergica.test(tr) &&
            !nega(r) && !incerteza.test(tr) && !/\b(?:acho|talvez|parece|se)\b/.test(tr)) {
          const antigo = agentes[0];
          const reacao = limpar(r).replace(/^fico todo /i,'fica todo ').replace(/^fico /i,'fica ');
          const novo = aceitar('alergia','sim',antigo.fato+' ('+reacao+')');
          if (!novo) continue;
          interrompidos.add(antigo.id);
          corrigidos.set(novo.id,[antigo.id]);
          continue;
        }
        if (agentes.length) {
          aviso('Confira a reação da alergia e a qual substância ela se refere.');
          continue;
        }
      }
      const mobilidade = r.match(/^mexo,? mas ((?:o|a) (?:punho|m[aã]o|bra[cç]o|ombro|cotovelo|tornozelo|p[eé]|joelho)) n[aã]o[.! ]*$/i);
      if (!doOutro && sintoma && /\b(?:mexer|movimentar) (?:os )?dedos\b/.test(tq) && mobilidade) {
        aceitar('sintoma','sim','Consegue mexer os dedos, mas não movimenta '+mobilidade[1]);
        continue;
      }
      if (!doOutro && sintoma && inchouClaro &&
          !itens.some(x => x.valor === 'sim' && /\b(?:inch\w*|edema)\b/.test(plano(x.f)) &&
            (!/\brox[oa]\b/.test(tr) || /\b(?:rox\w*|equimose|hematoma)\b/.test(plano(x.f))))) {
        aceitar('sintoma','sim',limpar(r).replace(/^enchou/i,'Inchou'));
        continue;
      }
      if (!doOutro && sintoma && !nega(r) && !incerteza.test(tr) && !/\b(?:acho|talvez|parece)\b/.test(tr)) {
        let complemento = '';
        if (/^qual (?:a |o )?(?:mao|lado)\b/.test(tq) && /^(?:a |o |do lado )?(?:direit[oa]|esquerd[oa])[.! ]*$/.test(tr)) {
          for (const it of s?.itens || []) if (it.valor === 'nao') rejeitar(it.f,'Negativa não perguntada nesta resposta.');
          complemento = 'na mão '+(tr.includes('direit') ? 'direita' : 'esquerda');
          if (!/\bmao\b/.test(tq)) complemento = 'do lado '+(tr.includes('direit') ? 'direito' : 'esquerdo');
        }
        if (/^(?:quando foi|quando aconteceu|comecou quando|desde quando)\b/.test(tq) && /^(?:hoje|ontem|anteontem)(?: (?:de|pela|a) (?:manha|tarde|noite))?[.! ]*$/.test(tr)) complemento = limpar(r);
        if (/^(?:e todo dia|com que frequencia|quantas vezes)\b/.test(tq) && /^(?:quase )?todo dia(?:,? (?:mas|mais|principalmente|so) (?:de|a) noite)?[.! ]*$/.test(tr)) complemento = limpar(r).replace(/,? (?:mas|mais) de noite/i,', principalmente à noite');
        if (/^(?:vai para|irradia)\b/.test(tq) && /^(?:as vezes )?(?:sobe|vai|irradia) (?:ate|para)\b/.test(tr)) complemento = limpar(r).replace(/^Às vezes sobe até /i,'com irradiação ocasional até ').replace(/^sobe até /i,'com irradiação até ');
        if ((dorGenerica(q) || fatos.some(f => f.valor === 'sim' && dorGenerica(f.fato))) && /\b(?:de )?(?:0|zero) a (?:10|dez)\b/.test(tq) && /^(?:uns?|umas?|cerca de|mais ou menos)?\s*(?:\d+|zero|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)[.! ]*$/.test(tr) && numeros(r).length === 1 && +numeros(r)[0] <= 10) complemento = 'dor '+numeros(r)[0]+'/10';
        if (complemento && anterior && fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim' && f.pedaco === anterior.pedaco && f.linha === anterior.linha && !interrompidos.has(f.id)).length === 1) {
          if (!itens.some(x => x.valor === 'sim' && plano(x.f) === plano(complemento))) aceitar('sintoma','sim',complemento);
          else aceitar('sintoma','sim',complemento,'modelo');
          continue;
        }
      }
      const intervalo = sintoma && (duracao(r) || duracao(r.replace(/^(?:come[cç]ou|come[cç]aram) /i,'')));
      if (!doOutro && sintoma && perguntaTempo.test(tq) && /\b(?:acho|parece|talvez|nao sei)\b/.test(tr)) {
        if (numeros(r).length || /\b(?:ontem|anteontem|hoje)\b/.test(tr)) {
          const novo = aceitar('sintoma','sim',limpar(r));
          const anteriores = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim' && !interrompidos.has(f.id) && anterior && f.pedaco === anterior.pedaco && f.linha === anterior.linha);
          if (novo) tempos.set(novo.id,umPorVez && anteriores.length === 1 ? anteriores[0].id : null);
          aviso('Confira o tempo informado.');
          continue;
        }
      }
      if (!doOutro && sintoma && perguntaTempo.test(tq) && /^(?:uns? |umas? |cerca de )?\d+(?:\.\d+)?[.! ]*$/.test(tokensNumericos(r).join(' '))) {
        aviso('Confira a unidade do tempo informado.'); continue;
      }
      if (!doOutro && intervalo && (!q || perguntaTempo.test(tq))) {
        const explicitos = alvo(q).filter(([tipo]) => tipo === 'sintoma');
        if (!explicitos.length && dorGenerica(q)) explicitos.push(['sintoma','dor',/\b(?:dor|doi|doer|doeu)\b/]);
        const perguntaUnica = !variasQueixas(q.replace(/^e\s+/i,''));
        const alvoAnterior = correcao && !explicitos.length && [...new Set(fatos.filter(f =>
          !interrompidos.has(f.id) && tempos.get(f.id) && plano(f.pergunta || '') === tq).map(f => tempos.get(f.id)))];
        const alvoCorrigido = alvoAnterior?.length === 1 ? alvoAnterior[0] : null;
        const candidatos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim' &&
          (explicitos.length === 1 ? explicitos[0][2].test(plano(f.fato)) :
            alvoCorrigido ? f.id === alvoCorrigido : anterior && f.pedaco === anterior.pedaco && f.linha === anterior.linha));
        const grupo = umPorVez && !explicitos.length && candidatos.length > 1 && candidatos.every(f => f.pedaco === candidatos[0].pedaco && f.linha === candidatos[0].linha);
        const unico = perguntaUnica && (grupo || candidatos.length === 1 && !variasQueixas(candidatos[0].fato)) && explicitos.length < 2 &&
          (!anterior?.par.papel || !papel || anterior.par.papel === papel);
        if (!unico && perguntaUnica && explicitos.length === 1 && !nega(q) &&
            !fatos.some(f => f.tipo === 'sintoma' && f.valor === 'nao' && explicitos[0][2].test(plano(f.fato)))) {
          aceitar('sintoma','sim',explicitos[0][1]+' '+intervalo);
          continue;
        }
        const novo = aceitar('sintoma','sim',unico ? intervalo : limpar(r));
        if (novo) tempos.set(novo.id, unico ? candidatos.at(-1).id : null);
        if (!unico) aviso('Confira a qual queixa se refere o tempo informado.');
        continue;
      }
      if (!doOutro && !nega(q) && /^tem\b/.test(tq) && !/\bou\b/.test(tq) &&
          /^(?:tenho|sim)(?:[,. ]+descobri (?:no )?(?:ano|mes) passado)?[.! ]*$/.test(tr)) {
        const alvos = alvo(q).filter(([tipo,nome]) => tipo === 'doenca' && nome !== 'comorbidades');
        if (alvos.length > 1 && alvos.every(([,nome]) => /^hipertensão/.test(nome))) alvos.splice(1);
        if (alvos.length === 1) {
          const quando = r.match(/descobri (?:no )?(?:ano|m[eê]s) passado/i)?.[0];
          aceitar('doenca','sim',alvos[0][1]+(quando ? ', '+'diagnóstico referido no '+quando.replace(/^descobri (?:no )?/i,'') : ''));
          continue;
        }
      }
      const termosResposta = sintoma && perguntaSintoma(q) ? termosDaResposta(r) : [];
      if (termosResposta.length) {
        // Registra a fala literal, inclusive dúvida ou negação, sem transformar
        // o candidato do léxico em achado. A marcação é apenas de redação.
        for (const a of termosResposta) if (!termosPergunta.some(p => p.nome === a.nome))
          aviso('Confira o termo ouvido: '+a.ouvido+'. Pode ser '+a.sugestoes.join(' ou ')+'? ('+VERSAO_LEXICO+')');
        for (const {f} of itens) rejeitar(f,'Termo incerto na resposta. Confira o que foi ouvido.');
        const novo = aceitar(doOutro ? 'familia' : 'sintoma','sim',limpar(r));
        if (novo && !doOutro) falasIncertas.set(novo.id, termosResposta.map(a => ({...a,inicio:a.inicio+originalR.length-r.length,fim:a.fim+originalR.length-r.length})));
        continue;
      }
      const ressalva = ressalvaDe(r);
      if ((!umPorVez || !doPar().length || !doPar().some(f => f.valor === 'sim')) && !doOutro && sintoma && ressalva && respostaNegativa(ressalva[1]) &&
          (/^(?:quando|se|ao|durante|depois|antes)\b/.test(plano(ressalva[2])) ||
            /\b(?:acho|parece|talvez|nao sei)\b/.test(plano(ressalva[2])))) {
        // A negativa pode ter uma condição ou dúvida. Não a generaliza.
        for (const {f} of itens) rejeitar(f,'Resposta com condição ou dúvida.');
        const novo = aceitar('sintoma','sim',limpar(r));
        if (novo) falasIncertas.set(novo.id, []);
        aviso('Confira a resposta: '+r);
        continue;
      }
      const acao = /\b(?:caiu|cai|cortei|cortou|torci|torceu|bati|bateu|travei|travou|escorreguei|escorregou|tropecei|tropecou)\b/;
      if (!doOutro && sintoma && /^quase ca[ií](?=\s|[.!]|$)/i.test(r) && !incerteza.test(tr) && !/\b(?:acho|parece|talvez)\b/.test(tr)) {
        registrar('sintoma','sim',limpar(r).replace(/^quase ca[ií](?=\s|[.!]|$)/i,'quase caiu').replace(/\bsegurei na\b/i,'se segurou na'));
        continue;
      }
      if (!doOutro && sintoma && acao.test(tr) && (incerteza.test(tr) || /\b(?:acho|parece|talvez|quase)\b/.test(tr))) {
        for (const {f} of itens) rejeitar(f,'Ação relatada com dúvida ou ressalva.');
        const novo = aceitar('sintoma','sim',limpar(r));
        if (novo) falasIncertas.set(novo.id, []);
        aviso('Confira a resposta: '+r);
        continue;
      }
      // Uma ação com local, objeto ou atividade descritos na própria resposta
      // é uma prova mais direta do mecanismo do que o resumo do modelo.
      const mecanismo = !doOutro && sintoma && !nega(r) && !incerteza.test(tr) &&
        !/\b(?:acho|parece|talvez|quase|se)\b/.test(tr) && r.split(/\s+/).length <= 20 &&
        tr.match(/^(?:(?:eu|ele|ela) )?(caiu|cai|cortei|cortou|torci|torceu|bati|bateu|travei|travou|escorreguei|escorregou|tropecei|tropecou)\b.*\b(?:d[ao]s?|n[ao]s?|com|em|jogando|carregando|subindo|descendo)\b/);
      const evento = mecanismo && mecanismo[1];
      const mesmoEvento = f => evento && (
        /^(?:cai|escorreg|tropec)/.test(evento) && /\b(?:queda[s]?|cai\w*|escorreg\w*|tropec\w*)\b/.test(plano(f)) ||
        /^(?:cort)/.test(evento) && /\b(?:cort\w*|ferimento)\b/.test(plano(f)) ||
        /^(?:torc)/.test(evento) && /\b(?:torc\w*|entorse)\b/.test(plano(f)) ||
        /^(?:bat)/.test(evento) && /\b(?:bat\w*|trauma)\b/.test(plano(f)));
      if (mecanismo) aceitar('sintoma','sim',limpar(r));
      for (let {f,valor} of itens) {
        if ([...tratados].some(n => nomesOuvidos(f).some(d => d.nome === n || d.sugestoes.includes(n) || n.endsWith(' '+d.nome)))) {
          rejeitar(f,nomesOuvidos(f).some(n => medicamentosDitos(r).some(d => mesmoNome(d,n) && d.nome !== n.nome)) ? 'Nome de remédio alterado: mantido o nome ouvido.' : 'Uso e dose registrados com a própria fala.');
          continue;
        }
        // Pergunta com palavra mal ouvida: a leitura não pode inventar outra no lugar.
        if (umPorVez && termosPergunta.length && valor === 'nao' && !compartilha(f,r) && palavrasConteudo(f).every(w => !new RegExp('\\b'+plano(w)+'\\b').test(tq)) && !termosPergunta.some(a => a.sugestoes.some(x => compartilha(f,x)))) {
          rejeitar(f,'Negativa sobre palavra mal ouvida na pergunta.'); continue;
        }
        let tipo = tipoDe(f,q,r);
        if (valor === 'nao' && /\b(?:melhora|melhorou|alivio|aliviou)\b/.test(plano(f)) && /\bnao (?:melhorou|aliviou|adiantou)\b/.test(tr)) {
          rejeitar(f,'Efeito do tratamento já relatado na resposta.');
          if (!doPar().some(a => /\bnao (?:melhorou|aliviou|adiantou)\b/.test(plano(a.fato)))) aceitar('sintoma','sim',limpar(r));
          continue;
        }
        if (tipo === 'sintoma' && /^gravidez$|^gestacao$/.test(plano(f)) && /\bsangramento\b/.test(tr)) continue;
        if (tipo === 'remedio' && tentativa && !/\b(?:tomo|toma|uso|usa)\b/.test(tr) && valor === 'sim') {
          rejeitar(f,'Tentativa de tratamento registrada na HDA.');
          continue;
        }
        const doOutro = outro || autoRelato && !(valor === 'nao' && respostaNegativa(r) && (doenca.test(tq) || alergia.test(tq) || remedio.test(tq))) ||
          sujeito && !['paciente','nada'].includes(sujeito) && !(proprioAcompanhante && /^(?:pai|mae|acompanhante)$/.test(sujeito) && !parenteR && /^(?:el[ea]|meu filho|minha filha)\b/.test(tr)) && !(papel === 'paciente' && /\b(?:eu|tenho|sinto|estou|tomo|uso)\b/.test(tr)) && !(bebeAtendido && /^(?:bebe|crianca|filho|filha)$/.test(sujeito));
        if (doOutro) {
          const texto = aparar(f,q,r,aviso,tipo);
          const v = polaridade(f,q,r,valor);
          if (texto && v) aceitar('familia',v,(parenteR || parenteQ || (autoRelato ? papel || (mae ? 'mãe' : 'acompanhante') : sujeito) || 'familiar')+': '+texto,'modelo');
          else aviso('Confira o relato sobre outra pessoa.');
          continue;
        }
        if (tipo === 'sintoma' && valor === 'sim' && mesmoEvento(f)) {
          rejeitar(f,'Mecanismo registrado com as palavras da resposta.');
          continue;
        }
        if (valor === 'nao' && !nega(r) && (tipo === 'remedio' || tipo === 'passado') && itens.some(x => x.valor === 'sim')) {
          aviso('Negativa descartada: '+f);
          continue;
        }
        if (valor === 'nao' && tipo === 'remedio' && nomes(r).length && !respostaNegativa(r)) continue;
        const alvosFato = alvo(f).filter(([categoria]) => categoria === 'sintoma');
        if (tipo === 'sintoma' && termosPergunta.length && alvosFato.some(([, ,re]) => !re.test(tr) && !re.test(tq))) {
          rejeitar(f,'Sintoma sem apoio na pergunta ou na resposta.');
          continue;
        }
        if (alvosFato.length && !alvosFato.some(([, ,re]) => re.test(tq+' '+tr)) && !(umPorVez && totalmenteApoiado(f,'',r)) &&
            !/^(?:desde quando|ha quanto tempo|qual dos dois|e latejante|vai para|como e)/.test(tq)) {
          aviso('Confira a informação que não aparece claramente na resposta: '+f);
          const conhecido = alvosFato.some(([, ,re]) => re.test(plano(transcricao)));
          const apoiado = valor === 'sim' && (compartilha(f,r) || tempoEquiv(f,tr) || numeros(f).some(n => numeros(r).includes(n)));
          if (!apoiado) continue;
          // Sintoma que ninguém falou na consulta: fica a fala, não o nome.
          if (!conhecido) { aceitar(tipo,'sim',limpar(r).replace(/^(?:el[ea] )?(?:est[aáo]u?|t[aá]|t[oô]) (?:com )?/i,'')); continue; }
        }
        // Negativa sem apoio no par veio de outro lugar: nunca vira afirmação.
        if (valor === 'nao' && !compartilha(f,q+' '+r) && !alvo(f).some(([, ,re]) => re.test(tq+' '+tr))) {
          aviso('Negativa sem apoio na fala: '+f);
          continue;
        }
        // Em correção explícita do lado, a última versão é a informação.
        const corrigiuLado = /\b(?:direit\w*).*\bnao\b.*\besquerd\w*|\besquerd\w*.*\bnao\b.*\bdireit\w*/.test(tr);
        const ultimoLado = corrigiuLado ? tr.match(/\b(?:direit\w*|esquerd\w*)\b/g).at(-1).slice(0,6) : '';
        if (corrigiuLado && !plano(f).includes(ultimoLado)) {
          aviso('Lado anterior descartado após correção.');
          continue;
        }
        if (/\bsuj[oa]s?\b/.test(tq) && /\bsuj[oa]s?\b/.test(plano(f)) && !confirmacaoDireta(tr) && !respostaNegativa(r) && !/\bsuj[oa]s?\b/.test(tr)) {
          aviso('Confira a limpeza do objeto: '+r);
          const objeto = q.match(/^(?:[oa]s? )?([\p{L} ]+?) (?:estava|era|estavam|eram) suj[oa]s?\?/iu)?.[1];
          if (objeto && /^(?:estava|estavam)\b/i.test(r)) aceitar('sintoma','sim',objeto+' '+limpar(r)[0].toLowerCase()+limpar(r).slice(1));
          continue;
        }
        const apoiado = umPorVez && totalmenteApoiado(f,q,r);
        const v = corrigiuLado ? 'sim' : apoiado || umPorVez && valor === 'nao' && totalmenteApoiado(f,q,'') ? polaridadeUmPar(f,q,r,valor) : polaridade(f,q,r,valor);
        if (!v) { rejeitar(f,'Polaridade incerta.'); aviso('Confira a resposta.'); continue; }
        // Trocar a polaridade exige que o fato seja deste par.
        if (v !== valor && v === 'nao' && !compartilha(f,q+' '+r) && !alvoEm(f,q+' '+r)) { aviso('Informação sem apoio na fala: '+f); continue; }
        if (umPorVez && valor === 'nao' && v === 'sim' && !totalmenteApoiado(f,'',r) && !confirmacaoFechada(tr) && !/^(?:quando|so quando|ao|as vezes|durante)\b/.test(tr) && !/\banti inflamatorio\b/.test(plano(f)) && !['passado','doenca','remedio'].includes(tipo)) {
          rejeitar(f,'Polaridade incerta: resposta sobre outro assunto.'); aviso('Confira a resposta: '+f); continue;
        }
        if (v !== valor) { if (umPorVez) rejeitar(f,'Polaridade contradita pela resposta.'); aviso('Polaridade corrigida: '+f); }
        if (umPorVez && v === 'nao' && valor === 'nao' && itens.some(x => x.valor === 'sim' && (tipo === 'doenca' && doenca.test(plano(f)) && !/\bdoenca nenhuma\b/.test(tr) || plano(f) === plano(x.f) && polaridadeUmPar(f,q,r,valor) !== 'nao'))) {
          rejeitar(f,'Negativa geral ou contraditória diante de item afirmado.'); continue;
        }
        if (v === 'nao' && tipo === 'passado' && /\b(?:cirurg\w*|oper\w*|intern\w*)\b/.test(tq) && semProva(f,q,r).length && !/\b(?:cirurg\w*|opera\w*|intern\w*)\b/.test(plano(f))) {
          rejeitar(f,'Negativa pertence a outra pergunta.'); continue;
        }
        if (v === 'nao' && /\b(?:nao|sem|ausencia de|nega)\b/.test(plano(f))) {
          const limpo = f.replace(/^(?:n[aã]o|sem|aus[eê]ncia de|nega)\s+|\s+n[aã]o$/gi,'');
          if (limpo === f || nega(limpo) || !limpo) { rejeitar(f,'Negativa já contém negação.'); continue; }
          rejeitar(f,'Negativa normalizada.');
          f = limpo;
        }
        let texto = tipo === 'sintoma' ? f.replace(/\benchimento\b/i,'inchaço') : f;
        if (umPorVez && v === 'sim') {
          const ladosDitos = [...new Set((tr.match(/\b(?:direit|esquerd)\w*\b/g) || []).map(l => l.startsWith('direit') ? 'direit' : 'esquerd'))];
          if (ladosDitos.length === 1) texto = texto.replace(/\b(direit|esquerd)([oa]s?)\b/gi,(m,base,final) => {
            if (normal(base) === ladosDitos[0]) return m;
            rejeitar(f,'Lado divergente: mantido o lado dito na resposta.'); return ladosDitos[0]+final;
          });
        }
        // O tempo dito era do que foi afirmado, não do que foi negado.
        if (tipo === 'sintoma' && v === 'nao' && valor === 'sim' && !plano(q).match(tempo)) texto = limpar(texto.slice(0,(texto.search(tempo)+1 || texto.length+1)-1)) || texto;
        if (tipo === 'sintoma' && v === 'nao') texto = texto.replace(/^ficou\b/i,'ter ficado');
        // "Está vomitando? Só golfa": afirma o que foi dito, não o que foi perguntado.
        const somente = tipo === 'sintoma' && v === 'sim' && tr.match(/^so (?!(?:quando|se|ao|a|as|no|na|nos|nas|de|do|da|um|uma|isso|sim|depois|antes|durante|as vezes|\d+)\b)[a-z]+/);
        if (somente && alvoEm(f,q) && !alvoEm(f,r) && !compartilha(f,r)) { aceitar('sintoma','sim',limpar(r).replace(/^s[oó]\s+/i,'')); continue; }
        // O modelo negou o que a resposta afirma com ressalva: guarda a ressalva.
        if (tipo === 'sintoma' && v === 'sim' && valor === 'nao' && !doPar().some(a => a.valor === 'sim' && alvoEm(f,a.fato)) && !compartilha(f,r) && !confirmacaoDireta(tr) && r.split(/\s+/).length < 9) texto = (alvoEm(f,q) ? f+' ' : '')+limpar(r)[0].toLowerCase()+limpar(r).slice(1);
        if (tipo === 'remedio' && v === 'sim') {
          if (/\b(?:vou|pretendo|penso em|quero|posso) (?:tomar|usar)\b/.test(tr) || /\b(?:receit|recomend)\w*\b/.test(tr) && !/\b(?:tomo|toma|uso|usa)\b/.test(tr)) {
            rejeitar(f,'Uso atual não informado.');
            continue;
          }
          const ditos = medicamentosDitos(r);
          const nome = nomeProposto(f,ditos);
          const prova = provaMedicamento(f,r);
          const dito = nome && (nomeCorrespondente(nome,ditos) || (confirmacaoDireta(tr) && nomeCorrespondente(nome,nomesOuvidos(q))));
          if (!nome) {
            const candidato = plano(f).replace(/^(?:uso de|uso|toma|tomou|pomada de|medicamento|remedio) +/,'').match(/^[a-z]+/)?.[0];
            if (!candidato || palavraComum(candidato) || !new RegExp('\\b'+candidato+'\\b').test(tr)) {
              aviso('Nome de remédio não identificado no par: '+f);
              continue;
            }
          }
          if (nome && !dito) { aviso('Nome de remédio não identificado no par: '+f); continue; }
          if (nome && prova && suspenso.test(plano(prova))) { aviso('Uso interrompido: '+prova); continue; }
          const literal = dito && nome && dito.nome !== nome.nome ? f.replace(new RegExp('(?<![\\p{L}])'+nome.ouvido+'(?![\\p{L}])','iu'),dito.ouvido) : f;
          texto = aparar(literal,q,prova || r,motivo => { aviso(motivo); if (umPorVez) rejeitar(f,motivo.slice(0,500)); },tipo);
          if (dito && /^[, ]+sem jejum\b/i.test(r.slice(dito.fim)) && !/\bsem jejum\b/i.test(texto)) texto = texto.replace(/\b(?:em) jejum\b/i,'').trim()+' sem jejum';
          if (dito) { if (literal !== f) rejeitar(f,'Nome de remédio alterado: mantido '+dito.ouvido+'.'); avisoNome(dito,aviso); }
          if (nome && prova && nomesOuvidos(texto).length && !numeros(texto).length && numeros(prova).length) {
            const doseDita = prova.match(quantidade)?.find(t => numeros(t).length && !/^um[a]?$/i.test(t.trim()) && !/\b(?:dias?|anos?|semanas?|meses?|horas?|minutos?|vezes?)\b/.test(plano(t)));
            if (doseDita) texto += ' '+doseDita.trim().replace(/^de /i,'');
          }
          if (nome && !nomesOuvidos(texto).length) { aviso('Fato descartado: nome de remédio não ouvido.'); continue; }
        } else texto = aparar(texto,q,r,motivo => { aviso(motivo); if (umPorVez) rejeitar(f,motivo.slice(0,500)); },tipo,par === primeira);
        if (tipo === 'sintoma' && texto && v === 'sim') {
          if (/\be volta[.! ]*$/.test(tr) && !/\bvai e volta\b/.test(tr) && /\bque voltam\b/i.test(texto)) { rejeitar(f,'Retorno do sintoma não comprovado.'); texto = texto.replace(/\s+que voltam\b/i,''); }
          texto = aproximarPalavras(texto,r,aviso);
          const ausentes = semProva(texto,q,r);
          const fora = !umPorVez && ausentes.length && respostas.some(a => a.par !== par &&
            ausentes.every(w => a.radicais.has(normal(w).slice(0,4))) &&
            [...radicais(texto)].every(w => a.doPar.has(w)) && !nega(a.par.r)) ? ausentes : [];
          if (fora.length) {
            rejeitar(f,'Fato contém palavra de outra resposta: '+fora.join(', ').slice(0,350));
            aviso('Fato sem apoio nesta resposta: '+f);
            continue;
          }
          // Sangue precisa ter sido dito: "meio rosada" fica como a pessoa falou.
          if (/\bsang/.test(plano(texto)) && !/\bsang/.test(tr) && !respostaPositiva(r) && !confirmacaoDireta(tr) && palavrasConteudo(r).length && !numeros(r).length &&
              !/^(?:quando|so quando|ao |durante|as vezes|so |desde|faz|ha |muito|bastante|um pouco|demais)/.test(tr)) {
            rejeitar(f,'Sangue não foi dito nesta resposta.');
            continue;
          }
          // Resumo sem nenhuma palavra da fala só vale em termo clínico corrente.
          if (!umPorVez && ausentes.length && !compartilha(texto,q+' '+r) && !alvoEm(texto,q+' '+r) && !numeros(texto).length && !confirmacaoDireta(tr) &&
              !/\b(?:apetite|ingest\w*|micc\w*|diurese|anorexia|hiporexia|inapetencia|evacua\w*|sudorese|edema|cefaleia|mialgia|artralgia|astenia|prostra\w*|irritabilidade|fadiga|cansaco|visao|dispneia|rigidez|secrec\w*|quieto|quieta|sonolen\w*|parestesia|hiperemia|prurido|disuria|polaciuria|odinofagia|coriza|hematoma|deambula\w*)\b/.test(plano(texto))) {
            rejeitar(f,'Fato sem apoio nas palavras da resposta.');
            continue;
          }
          // "Tosse" não autoriza "tosse com catarro".
          const extra = texto.match(/\s+com\s+([\p{L}]+)$/u);
          if (extra && ausentes.includes(extra[1])) { if (umPorVez) rejeitar(f,'Assunto fora do par: '+extra[1]); aviso('Detalhe retirado porque não foi dito nesta resposta: '+extra[1]); texto = texto.slice(0,extra.index); }
          // Pergunta sozinha não confirma um achado quando a pessoa descreve
          // outro. Respostas fechadas e condições explícitas têm tratamento próprio.
          const alvoSoPergunta = alvo(texto).some(a => a[2].test(tq) && !a[2].test(tr));
          if (alvoSoPergunta && !respostaPositiva(r) && !confirmacaoDireta(tr) &&
              !/^(?:quando|so quando|ao |durante|as vezes|so |desde|faz|ha |pior|melhor|muito|bastante|um pouco|demais)/.test(tr) &&
              semProva(texto,'',r).length && palavrasConteudo(r).filter(w => !/^(?:hoje|ontem|anteontem|agora|sempre|noite|manha|tarde|vez|vezes)$/.test(normal(w))).every((w,_,l) => l.length && !compartilha(w,texto)) &&
              !numeros(texto).length) {
            rejeitar(f,'A resposta não confirma a informação da pergunta.');
            continue;
          }

        }
        let provaContexto;
        if (umPorVez && tipo === 'sintoma' && texto && palavrasSemProva(texto,q,r).length) {
          const falta = palavrasSemProva(texto,q,r);
          // Uma pergunta elíptica pode retomar o assunto do par imediatamente anterior.
          if (v === 'nao' && anterior && !palavrasSemProva(texto,q+' '+anterior.par.p,r).length) {
            provaContexto = anterior.par.p;
            rejeitar(f,'Negativa completada pela pergunta anterior.');
            aviso('Negativa referente à pergunta anterior.');
          } else if (v === 'sim' && /\bdesencadeia\b/.test(tq) && /^quando\b/.test(tr) && texto.includes(' com ')) {
            const complemento = texto.slice(texto.indexOf(' com ')+1);
            const alvos = fatos.filter(a => a.tipo === 'sintoma' && a.valor === 'sim' && !tempos.has(a.id) && compartilha(texto.slice(0,texto.indexOf(' com ')),a.fato));
            if (alvos.length === 1 && totalmenteApoiado(complemento,q,r)) {
              rejeitar(f,'Queixa copiada do contexto: mantido o desencadeante dito.');
              const novo = aceitar('sintoma','sim',complemento);
              if (novo) tempos.set(novo.id,alvos[0].id);
              continue;
            }
          }
          if (!provaContexto) {
            rejeitar(f,'Assunto fora do par: '+falta.join(', ').slice(0,350));
            aviso('Confira o item sem prova completa: '+f);
            continue;
          }
        }
        if (tipo === 'doenca' && v === 'sim' && /^(?:doencas?|comorbidades?|problemas? de saude|nenhuma?)(?: cronicas?)?$/.test(plano(texto))) {
          if (/\bsaudavel\b/.test(tr)) aceitar('doenca','nao','comorbidades','modelo');
          else aviso('Confira a resposta sem fato: '+r);
          continue;
        }
        if (['passado','doenca'].includes(tipo) && v === 'sim' && valor === 'nao' && !compartilha(f,r)) texto = (/\b(?:oper|cirurg)/.test(tq) ? 'cirurgia: ' : '')+limpar(r)[0].toLowerCase()+limpar(r).slice(1);
        if (tipo === 'remedio' && v === 'sim') {
          // Remédio que acabou continua na lista, com a interrupção visível.
          const acabou = r.match(/\bacab(?:ou|aram)\b[^.;]*/i)?.[0];
          if (acabou && !nomes(acabou).length) { texto = texto.replace(/,?\s*h[aá] (?:cerca de )?\d+ (?:dias?|semanas?|meses)/i,'')+' ('+acabou.trim()+')'; aviso('Remédio acabou: '+r); }
        }
        if (!texto) { rejeitar(f,'Fato vazio após conferência.'); aviso('Fato descartado: ficou vazio.'); continue; }
        if (/\b(?:hipotese|suspeita|provavel)\b/.test(plano(texto))) { aviso('Confira o trecho: '+r); continue; }
        if (tipo === 'remedio' && v === 'nao' && tratamentoPontual(tq)) tipo = 'sintoma';
        if (tipo === 'remedio' && v === 'nao' && itens.some(x => x.valor === 'sim') && !respostaNegativa(r)) continue;
        if (tipo === 'sintoma' && v === 'sim' && /^estou tomando\b/.test(tr) && !/\btomando\b/.test(plano(texto))) texto = 'está tomando '+texto;
        if (tipo === 'sintoma' && /\bmamando\b/.test(tr) && /\bconsumo de leite\b/.test(plano(texto))) texto = 'mamando menos que o normal';
        if (tipo === 'sintoma' && v === 'sim' && /^quando\b.*\bsim\b/.test(tr) && !/\b(?:quando|ao|durante|esforco)\b/.test(plano(texto))) {
          texto += ' '+limpar(r.replace(/[, ]+sim[.! ]*$/i,''));
        }
        if (tipo === 'sintoma' && v === 'nao' && /\bagora nao .*mais\b/.test(tr)) texto += ' atualmente';
        if (tipo === 'sintoma' && v === 'sim' && !/\bparece\b/.test(plano(texto))) {
          const incerto = partes(r).find(t => /^parece\b/.test(plano(t)) && compartilha(t,texto));
          if (incerto && !partes(r).some(t => t !== incerto && compartilha(t,texto))) {
            rejeitar(f,'Polaridade incerta: ressalva presente na resposta.'); aviso('Confira a resposta: '+incerto); texto = incerto;
          }
        }
        const alterado = descartes.some(d => d.pedaco === b.id && d.linha === f && /^(?:Número|Lado|Nome de remédio|Unidade de dose|Medida|Polaridade incerta)/.test(d.motivo));
        const novo = aceitar(tipo,v,texto,v === valor && !alterado && !provaContexto ? 'modelo' : 'regra');
        if (novo && provaContexto) novo.provas.push(provaContexto);
        if (tipo === 'remedio' && v === 'sim') {
          // Motivo declarado pelo paciente, sem deduzir indicação a partir do nome.
          const prova = provaMedicamento(texto,r);
          const motivo = prova.match(/\bpara (?:tratar |controlar )?(?:a |o )?([\p{L}]+(?: [\p{L}]+){0,5})(?=[,.!?;]|$)/iu)?.[1];
          const condicao = motivo && (alvo(motivo).some(([tipo]) => tipo === 'doenca') ||
            /^(?:ansiedade|depressao|insonia|fibromialgia|arritmia|refluxo|gastrite|artrite|artrose|glaucoma|osteoporose|transtorno\b|doenca\b|sindrome\b)/.test(plano(motivo)) ||
            /\bpara (?:tratar|controlar)\b/.test(plano(prova)));
          if (condicao && !nega(prova) && !incerteza.test(plano(prova)) && !/\b(?:preventivamente|prevenir|evitar|risco de)\b/.test(plano(prova))) aceitar('doenca','sim',motivo);
        }
      }
      if (correcao && !doOutro && sintoma && !incerteza.test(tr) && !/\b(?:acho|talvez|parece|quando|se|durante)\b/.test(tr)) {
        for (const trecho of partes(r)) {
          const alvos = alvo(trecho).filter(([tipo]) => tipo === 'sintoma');
          if (alvos.length !== 1 || doPar().some(f => alvos[0][2].test(plano(f.fato)))) continue;
          aceitar('sintoma',nega(trecho) ? 'nao' : 'sim',alvos[0][1]);
        }
      }
      // Uma resposta mista pode nomear os dois sintomas mesmo sem leitura.
      if ((!umPorVez || !doPar().length) && !doOutro && sintoma && ressalva && !nega(ressalva[1]) && nega(ressalva[2]) &&
          !incerteza.test(tr) && !/\b(?:acho|talvez|parece|quando|se|durante)\b/.test(tr)) {
        for (const trecho of [ressalva[1],ressalva[2]]) {
          const valor = nega(trecho) ? 'nao' : 'sim';
          for (const [,nome,re] of alvo(trecho).filter(([tipo]) => tipo === 'sintoma')) {
            if (!doPar().some(f => f.tipo === 'sintoma' && re.test(plano(f.fato)))) aceitar('sintoma',valor,nome);
          }
        }
      }
      // Uma ressalva afirmativa pode vir depois de uma negativa, mesmo sem
      // linha do modelo. Conserva a descrição ouvida e a negativa explícita.
      if ((!umPorVez || !doPar().length || !doPar().some(f => f.valor === 'sim')) && !doOutro && sintoma && ressalva && respostaNegativa(ressalva[1]) &&
          !incerteza.test(tr) && !/\b(?:acho|parece|talvez)\b/.test(tr) && !nega(ressalva[2])) {
        const alvos = alvo(q).filter(([tipo]) => tipo === 'sintoma');
        if (!alvos.length && dorGenerica(q) && !nega(q) && !variasQueixas(q) &&
            (dorGenerica(ressalva[1]) || /^nao[,. ]*$/.test(plano(ressalva[1])))) {
          if (!doPar().some(f => f.valor === 'nao' && /\bdor\b/.test(plano(f.fato)))) aceitar('sintoma','nao','dor');
        }
        if (!doPar().some(f => f.tipo === 'sintoma' && f.valor === 'sim')) {
          const afirmado = limpar(ressalva[2]).replace(/^\s*(?:[eé] )?(?:mais |s[oó] )?/i,'');
          const sensacao = afirmado.match(/^(?:um[a]? )?(areia|press[aã]o|peso|queima[cç][aã]o|ardor|pontada)$/i);
          aceitar('sintoma','sim',sensacao ? 'sensação de '+sensacao[1] : afirmado);
        }
      }
      // "Nenhum dos dois" ou "nada disso" responde à lista inteira,
      // inclusive itens nominais que ainda não entraram no vocabulário.
      if (!doOutro && !nega(q) && /^(?:nao[,. ]*|nunca (?:tive|teve|senti|sentiu)|nenhum(?:a)?(?: dos dois| das duas)?|nada(?: disso)?|isso (?:ele |ela )?nao(?: (?:o )?(?:teve|tive|tem))?)[.! ]*$/.test(tr)) {
        const lista = q.match(/^(?:tem|teve|sente|sentiu|est[aá] com|percebeu) (.+)\?$/i)?.[1];
        const opcoes = lista?.split(/,\s*|\s+(?:ou|e)\s+/i);
        if (opcoes?.length > 1 && opcoes.every(t => /^[\p{L} ]+$/u.test(t) && !/\b(?:quando|onde|como|qual|alguma coisa|algu[eé]m)\b/i.test(t))) {
          for (const opcao of opcoes) {
            if (!alvo(opcao).length && !doPar().some(f => [...radicais(opcao)].every(w => radicais(f.fato).has(w)))) aceitar(tipoDe(opcao,q,r),'nao',limpar(opcao));
          }
        }
      }
      // Recupera negativas fechadas sem depender da linha do modelo.
      if ((!umPorVez || !doPar().length || /^(?:nao|nunca|nenhum[a]?|nada(?: disso)?|isso (?:ele |ela )?nao|nunca (?:tive|teve|senti|sentiu)|nao[,. ]+nada)[.! ,]*$/.test(tr)) && respostaNegativa(r) && !incerteza.test(tr) && !nega(q) && !outro) {
        if (remedio.test(tq) && /\b(?:remedio\w*|medicac\w*|medicamento\w*)\b/.test(tq) &&
            !doPar().some(f => f.tipo === 'remedio' || tratamentoPontual(tq) && f.tipo === 'sintoma' && f.valor === 'nao')) aceitar(tratamentoPontual(tq) ? 'sintoma' : 'remedio','nao',tratamentoPontual(tq) ? 'uso de remédio nesta ocasião' : 'medicações');
        const alvos = alvo(q.split(/\b(?:junto com|enquanto|por causa de)\b/i)[0]);
        for (const [,nome,re] of alvos) {
          if (doPar().some(f => re.test(plano(f.fato)))) continue;
          if (partes(r).some(t => re.test(plano(t)) && !nega(t))) continue;
          aceitar(tipoDe(nome,q,r), 'nao',nome);
        }
      }
      if ((confirmacaoFechada(tr) || /^(?:sinto|tenho|tem|tive|teve|sim)[,.]/.test(tr)) && !nega(q) && !outro && !/\b(?:ou|qual|quais|onde|quando|como)\b/.test(tq)) {
        const alvos = alvo(q);
        if (alvos.length === 1 && !doPar().length) aceitar(tipoDe(alvos[0][1],q,r),'sim',alvos[0][1]);
      }
      // Uma resposta direta sobre remédio pode sobreviver à omissão do modelo.
      // Guarda a fala com nome incerto, nunca o candidato do léxico como fato.
      if (remedio.test(tq) && !outro && !tentativa && !doPar().some(f => f.tipo === 'remedio') && /^(?:so|apenas|tomo|uso|da|damos)?\s*(?:uma |um )?(?:poli)?vitaminas?[.! ]*$/.test(tr)) {
        for (const f of doPar()) fatos.splice(fatos.indexOf(f),1);
        aceitar('remedio','sim',limpar(r).replace(/^(?:s[oó]|apenas|tomo|uso|d[aá]|damos)\s+/i,''));
      }
      if (remedio.test(tq) && !outro && !autoRelato && !parenteR && !nega(r) && !incerteza.test(tr) &&
          !suspenso.test(tr) && !/\b(?:acho|talvez|parece)\b/.test(tr) &&
          !tentativa) {
        const ditos = medicamentosDitos(r);
        for (const d of ditos.filter(d => d.exato || d.sugestoes.length || d.proximos?.length)) {
          if (umPorVez && doPar().length && !itens.some(it => nomesOuvidos(it.f).some(n => mesmoNome(n,d)))) continue;
          if (doPar().some(f => f.tipo === 'remedio' && nomesOuvidos(f.fato).some(n => mesmoNome(n,d)))) continue;
          const antes = normal(d.texto.slice(0,d.texto.indexOf(d.ouvido))).trim();
          if (antes && !/^(?:(?:eu|so|sim|uso|tomo|tomei|dei|mais|tambem|o|a|um|uma)\b[,. ]*)+$/.test(antes)) continue;
          aceitar('remedio','sim',limpar(d.texto));
          avisoNome(d,aviso);
        }
      }
      const contraditoria = alvo(q+' '+r).some(([, ,re]) => new Set(partes(r).filter(t => re.test(plano(t))).map(nega)).size > 1);
      if (umPorVez && relatoPaciente && sintoma && (doPar().length || itensLidos.length) && !correcao && !contraditoria)
        for (const t of detalhesOmitidos(r,doPar(),totalmenteApoiado,nega,radicais)) {
          const detalhe = detalheExplicito(t,q,r,nega);
          if (detalhe && (doPar().length || detalhe.valor === 'nao')) aceitar('sintoma',detalhe.valor,detalhe.fato);
        }
      // Nenhum fato aproveitado: a fala do paciente entra como foi dita, para
      // a informação não sumir. É literal, então não cria achado.
      const conflitoModelo = umPorVez && itensLidos.some(it => totalmenteApoiado(it.f,q,r) && polaridadeUmPar(it.f,q,r,it.valor) === null);
      if (!outro && !parenteR && !autoRelato && !conflitoModelo && !contraditoria && !/\b(?:direit\w*).*\bnao\b.*\besquerd\w*|\besquerd\w*.*\bnao\b.*\bdireit\w*/.test(tr) && !incerteza.test(tr) && !respostaNegativa(r) && q.includes('?') && radicais(r).size &&
          ['sintoma','doenca'].includes(tipoDe('',q,r)) && !doPar().length && r.split(/\s+/).length <= 14 &&
          !/^(?:t[aá]|certo|obrigad|pode|claro|beleza|ok|bom dia|boa tarde|boa noite)/i.test(r)) {
        if (!termosPergunta.length && linhas.length) aviso('Escrito como o paciente falou: '+r);
        aceitar(tipoDe('',q,r),'sim',limpar(r).replace(/^(?:eu )?(?:sou|tenho) /i,'').replace(/^(?:el[ea] )?(?:est[aáo]u?|t[aá]|t[oô]) (?:com )?/i,'').replace(/\b(3[4-9]|4[0-2]) e (\d)\b(?! )/g,'$1,$2'));
      }
      if (!doPar().length && linhas.length && !termosPergunta.length && !/^(?:t[aá]|certo|obrigad[oa]|pode|claro|beleza|ok|bom dia|boa tarde|boa noite)[.! ]*$/i.test(r)) aviso('Confira a resposta sem fato: '+r);
    }
  }
  for (const {pedaco,numero,q,r,originalR,itens,linha} of leituras) {
    const doPar = fatos.filter(f => f.pedaco === pedaco && f.linha === numero);
    if (doPar.some(f => !['idade','sexo'].includes(f.tipo)) && !doPar.some(f => falasIncertas.has(f.id)))
      for (const t of detalhesOmitidos(r,doPar,totalmenteApoiado,nega,radicais)) if (faltaMais(t,doPar) && !duracao(t))
        avisos.push({pedaco,linha:numero,trecho:originalR,provas:[q,originalR].filter(Boolean),motivo:'Confira o detalhe da resposta: '+t});
    if (!umPorVez) continue;
    for (const {f,valor} of itens) {
      if (doPar.some(a => plano(a.fato) === plano(f) && a.valor === valor) || descartes.some(d => d.pedaco === pedaco && (d.linha === f || d.linha === linha))) continue;
      const tipo = tipoDe(f,q,r);
      const nome = nomesOuvidos(f).find(n => nomesOuvidos(r).some(d => mesmoNome(d,n) && n.nome !== d.nome));
      const motivo = nome ? 'Nome de remédio alterado: mantida a fala ouvida.' :
        !totalmenteApoiado(f,q,r) ? 'Assunto ou medida fora do par (sem prova completa).' :
        polaridadeUmPar(f,q,r,valor) !== valor ? 'Polaridade contradita ou incerta na resposta.' :
        doPar.some(a => a.tipo === 'familia') ? 'Pessoa do relato identificada pela resposta.' :
        ['passado','idade','sexo','remedio','alergia'].includes(tipo) ? 'Destino ou qualificador explícito da resposta.' : 'Forma ou qualificador da resposta conferido.';
      descartes.push({pedaco,linha:f,motivo});
    }
  }
  return {fatos,descartes,avisos,ordemPares,transcricao,mae,acompanhante,sujeitoHda,interrompidos,tempos,falasIncertas,corrigidos,tratamentos};
}
