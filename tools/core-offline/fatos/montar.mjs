import { ajustar, revisar, CAMPOS } from '../../core-texto-local/ajustar.mjs';
import { TEXT_API_CONTRACT, validateCoreTextResponse } from '../../../supabase/functions/_shared/nexa-core-text-adapter.mjs';
import { reviewMedicationVolume } from '../../../supabase/functions/_shared/nexa-medication-review.mjs';
import { FACTS_AUDIT_VERSION, FactsOfflineAuditSchema } from '../../../core/schemas/radar-record.mjs';
import { assertValid } from '../../../core/schemas/engine.mjs';
import { sha256 } from '../../../core/lib/util.mjs';
import { conferir, duracao, normal, numeros, provaMedicamento, radicais } from './conferir.mjs';
import { marcarNomes, sugestaoVisivel } from './nomes-ouvidos.mjs';

const AUSENTE = 'NÃO RELATADO NA CONSULTA';
const base = () => Object.fromEntries(CAMPOS.map(k => [k, k === 'meta_idade_anos' ? '' : k === 'meta_sexo' ? 'INDETERMINADO' : AUSENTE]));
const limpar = t => t.trim().replace(/[.;]+$/, '');
const minuscula = t => t[0].toLocaleLowerCase('pt-BR') + t.slice(1);
// Queixa em forma de nome, sem primeira pessoa: "Cortei o dedo" vira "corte no dedo".
function nominal(t) {
  const em = a => a.toLowerCase() === 'a' ? 'na' : a.toLowerCase() === 'as' ? 'nas' : a.toLowerCase() === 'os' ? 'nos' : 'no';
  return t.replace(/^(?:eu|ele|ela)\s+(?=cai|caí|cort|torc|bat|trav|escorreg|trope[cç])/i,'')
    .replace(/^(?:caí|cai|caiu)(?=\s|$)/i,'queda').replace(/^(?:escorreguei|escorregou)\b/i,'escorregão')
    .replace(/^(?:cortei|cortou)\s+(os?|as?)\b/i,(_,a) => 'corte '+em(a))
    .replace(/^(?:bati|bateu)\s+(?:com\s+)?(os?|as?)\b/i,(_,a) => 'batida '+em(a))
    .replace(/^(?:torci|torceu)$/i,'torção')
    .replace(/^(?:torci|torceu)\s+(os?|as?)\b/i,(_,a) => 'torção d'+a.toLowerCase())
    .replace(/\be ca[ií](?=\s|$)/gi,'com queda').replace(/^travei\b/i,'travou').replace(/^tropecei\b/i,'tropeçou');
}

function queixa(f) {
  const texto = nominal(limpar(f.fato)).replace(/^reclama(?:ndo)? d([aeo]) /i, (_,g) => g === 'o' ? 'queixa no ' : 'queixa na ').replace(/^(?:paciente refere |paciente relata |eu |estou com |sinto |tenho |minha |meu |um[a]? |apareceram |começou com )+/i,'')
    .replace(/\b(dor [\p{L}]+) queimação\b/iu,'$1 em queimação').replace(/^torceu o |^torci o /i,'torção do ').replace(/^garganta dolorosa/i,'dor de garganta')
    .split(/[,;.]|\b(?:desde|h[aá]|faz|ontem|hoje|anteontem|come[cç]ou|jogando|do lado|quando|que)(?=\s|$)/i)[0].trim().replace(/\s+(?:de|da|do|no|na|em|com|e|que|para)$/i,'');
  if (/^(?:ja |já )?(?:tem|faz|desde|ha|há|dura|duracao|uma?|duas?|\d+)\b/i.test(texto)) return '';
  return /^dor (?:de )?\d+$/i.test(texto) ? 'dor' : texto;
}
const lista = itens => itens.length < 2 ? itens.join('') : itens.slice(0, -1).join(', ') + ' e ' + itens.at(-1);
const dose = /\b(?:mg|mcg|g|ml|ui|miligramas?|microgramas?|gramas?|mililitros?|gotas?|comprimidos?)\b/i;
const horario = /(?:[àa] noite|(?:de|pela) manhã|[àa] tarde|(?:no|depois do) almoço|antes de dormir|de \d+ (?:em|e) \d+ horas|\d+ vezes ao dia)\b/i;
const verbos = new Map(Object.entries({ comeu:'comeu', fumo:'fuma', bebo:'bebe', como:'come', mexo:'mexe', perdi:'perdeu', consegui:'conseguiu', consigo:'consegue', ouço:'ouve', lavei:'lavou', sou:'é',
  tomei:'tomou', tomo:'toma', uso:'usa', usei:'usou', senti:'sentiu', sinto:'sente', tive:'teve', tenho:'tem',
  comi:'comeu', bebi:'bebeu', coloquei:'colocou', passei:'passou', fiquei:'ficou', estou:'está', estava:'estava',
  cortei:'cortou', fiz:'fez', caí:'caiu', bati:'bateu', torci:'torceu', vomitei:'vomitou', acordei:'acordou',
  comecei:'começou', parei:'parou', operei:'operou', tirei:'tirou', esqueci:'esqueceu',
  mergulhei:'mergulhou', segurei:'segurou', escorreguei:'escorregou', tropecei:'tropeçou', travei:'travou' }));
function terceiraPessoa(t, f) {
  const literal = trecho => normal(limpar(f.trecho)).includes(normal(trecho));
  const converter = (frase, inicio = true) => {
    if (/^uso de\b/i.test(frase)) return frase.replace(/^(uso de .+?) interrompido$/i,'$1, interrompido');
    const m = frase.match(/^(?:eu\s+)?(?:(?:n[aã]o|j[aá]|s[oó]|ainda|tamb[eé]m)\s+)*([\p{L}]+)/iu);
    const verbo = m?.[1].toLowerCase();
    if (!verbo) return frase;
    if (verbos.has(verbo)) {
      if (verbo === 'sou' && /^sou (?:canhot[oa]|destr[oa])$/i.test(frase)) return frase.slice(4);
      return frase.replace(/^eu\s+/i,'').replace(new RegExp('(?<![\\p{L}])'+verbo+'(?![\\p{L}])','iu'), verbos.get(verbo));
    }
    if (!literal(frase)) return frase;
    // Se não souber conjugar uma fala literal, conserva as palavras entre aspas.
    const nominal = /^(?:[oa]s?|uma?|\d+|dor|febre|tosse|enjoo|cansaço|dedo|lado|corte|sangue|xixi|h[aá]|faz)\b/i.test(frase);
    const primeiraPessoa = /^eu\b/i.test(frase) || /(?:ei|[uú]i|[ií]|ç[oô])$/i.test(verbo);
    const incerta = inicio && !nominal && normal(limpar(f.trecho)) === normal(frase) &&
      (f.origem === 'regra' || /[oíi]$/i.test(verbo) && frase.includes(' '));
    return primeiraPessoa && !nominal || incerta ? '“'+frase+'”' : frase;
  };
  const texto = converter(t).replace(/mas eu sempre como$/i,'de consumo habitual').replace(/^(perdeu [\p{L}\d]+ quilos?) e ([\p{L}\d]+ meses?)$/iu,'$1 em $2');
  if (texto.startsWith('“')) return texto;
  return texto.replace(/(,\s*|\b(?:mas|quando|porque|e)\s+)([^,;]+)/giu, (_,ligacao,frase) => ligacao+converter(frase,false));
}
function detalhe(f) {
  let t = limpar(f.fato).replace(/\b(?:desde )?anteontem\b/gi, 'há 2 dias');
  if (f.tipo === 'sintoma' && f.valor === 'sim') {
    const escala = /\b(?:0|zero) a (?:10|dez)\b/.test(normal((f.pergunta || '')+' '+f.trecho));
    if (!escala) t = t.replace(/^dor (?:de )?(\d+)$/i,'dor de intensidade $1 (escala não informada)');
    t = t.replace(/\b(dor [\p{L}]+) queimação\b/iu,'$1 em queimação').replace(/\bnao o passou\b|\bnão o passou\b/gi,'não passou').replace(/^Fez uso de de\b/i,'Tomou de');
    t = t.replace(/\bperdeu três quilos e dois meses\b/gi,'perdeu três quilos em dois meses').replace(/\b(d[ao]) minh[ao] (mãe|pai|esposa|marido|irmã|irmão)\b/gi,'$1 $2').replace(/\b(d[ao]) meu (pai|marido|irmão)\b/gi,'$1 $2');
    if (escala) t = t.replace(/\bdor de (\d+)(?![\d/])/i,(_,n) => +n <= 10 ? 'dor '+n+'/10' : 'dor de '+n);
    t = t.replace(/^lateja$/i,'latejante').replace(/^não conseguindo\b/i,'não consegue').replace(/^ilíquida$/i,'líquida').replace(/^xixi normal$/i,'controle urinário preservado')
      .replace(/^incomoda luz e barulho$/i,'incômodo com luz e barulho').replace(/^escorrendo de nariz$/i,'coriza')
      .replace(/^reclamação do ouvido/i,'queixa no ouvido').replace(/^vômitos uma vez$/i,'vômito uma vez')
      .replace(/^mais quiet([oa]), mas responde$/i,'está mais quiet$1, mas responde')
      .replace(/\bontem e carregando\b/i,'ontem, ao carregar');
    t = t.replace(/\b(?:faz|há|já são|já tem)\s+([\p{L}\d ]+?)\s+(dias?|horas?|minutos?|semanas?|mes(?:es)?|anos?)\b/giu, m => duracao(m) || m);
  }
  if (f.tipo === 'sintoma' && f.valor === 'sim') t = t.replace(/^torceu o pé/i,'torção do pé').replace(/^reclama(?:ndo)? d([aeo]) /i, (_,g) => g === 'o' ? 'queixa no ' : 'queixa na ').replace(/^vomitou\b/i, /^vomitou uma vez$/i.test(t) ? 'vômito' : 'vômitos').replace(/^(?:eu )?torci\b/i, 'torção de').replace(/^torção de o\b/i, 'torção do').replace(/lado esquerda/g, 'lado esquerdo');
  if (f.tipo === 'sintoma' && f.valor === 'sim' && f.origem === 'modelo') t = t.replace(/\bcomeçou\b/gi, 'com início').replace(/\bcom fala muito\b/gi, 'ao falar bastante').replace(/\bcólica piora\b/gi, 'cólica com piora').replace(/\bevacuação líquida\b/gi, 'fezes líquidas');
  if (f.valor === 'nao') return t.replace(/^rem[eé]dio para\b/i,'uso de remédio para').replace(/\benchimento\b/gi,'inchaço').replace(/^chora quando urina$/i,'choro ao urinar').replace(/^pomada que melhorou$/i,'melhora com a pomada').replace(/^nega\s+/i, '').replace(/^bateu a cabeça/i,'batida na cabeça').replace(/^fumo$|^fumar?$|^fuma\b.*/i,'tabagismo')
    .replace(/^vomit(?:ar|ou)$/i,'vômitos').replace(/^já teve isso antes$/i,'episódio semelhante anterior');
  if (f.tipo === 'sintoma' && /^(?:vai|irradia) até\b/i.test(f.trecho)) t = t.replace(/\blocalizada na\b/i, 'até a').replace(/\blocalizada no\b/i, 'até o');
  if (f.tipo === 'passado') {
    t = t.replace(/^((?:Vacina[^:]*|Vacinação):)\s+tomei\b/i,'$1 tomada');
    const lados = [...new Set(normal(f.trecho).match(/\b(?:direit[oa]|esquerd[oa])\b/g) || [])];
    if (lados.length === 1 && !/\b(?:direit|esquerd)/.test(normal(t))) t += ' (lado ' + (lados[0].startsWith('direit') ? 'direito' : 'esquerdo') + ')';
  }
  if (f.tipo === 'remedio') {
    if (!dose.test(t) && !numeros(t).length) t += ' (dose não informada)';
    const prova = provaMedicamento(t, f.trecho);
    const h = prova.match(horario)?.[0];
    if (h && !horario.test(t)) t += ', ' + h;
  }
  // O ouvido automático põe um "o" que não existe: "não o resolveu".
  t = t.replace(/(?<!\p{L})(n[aã]o) o (?=(?:fez|\p{L}{2,}(?:ou|eu|iu|ei|edi|aca|oca))(?!\p{L}))/giu,'$1 ');
  if (f.tipo === 'alergia') t = t.replace(/^(?:sim,?\s+)?tenho,?\s+(?:a|ao|[àa]s?)?\s*(?=\p{L}{3})/iu,'');
  if (f.tipo === 'familia') t = t.replace(/^(mae|irmao|irma|avo):/i,(_,p) => ({mae:'mãe',irmao:'irmão',irma:'irmã',avo:'avô ou avó'}[p.toLowerCase()])+':');
  if (f.tipo === 'sintoma') t = t.replace(/^ralo n([ao])\b/i,'escoriação n$1').replace(/^debateu ou mordida na língua$/i,'abalos ou mordedura de língua');
  if (['remedio','alergia'].includes(f.tipo)) t = t.replace(/^de\s+(?=\p{L})/iu,'');
  if (['remedio','alergia'].includes(f.tipo)) return marcarNomes(t, /^(?:sim|isso|exatamente|correto)[.! ]*$/i.test(f.trecho) ? [f.trecho,f.pergunta || ''] : [f.trecho]);
  if (/^coração dispara do nada$/i.test(t)) return 'palpitações de início súbito';
  if (/^comeu .*mas eu sempre como$/i.test(t)) return t.replace(/mas eu sempre como$/i,'alimento de consumo habitual');
  if (/^(?:comeu|dura|mama|cansa|larga|golfa|vomita|está mais quiet[oa]|relata aspecto aguado|quase caiu)\b/i.test(t)) return t;
  if (/^(?:hoje|ontem|anteontem)(?: de (?:manhã|tarde|noite))?$/i.test(t) ||
      /^quase todo dia, principalmente à noite$/i.test(t)) return t;
  return terceiraPessoa(t,f);
}

// Cada unidade de texto tem seus IDs e as provas originais. As frases de
// fechamento e os campos vazios são convenções do contrato, sem fato clínico.
export function montar(conferencia) {
  const { transcricao, mae, acompanhante } = conferencia;
  const historia = conferencia.corrigidos;
  const ordem = f => historia.get(f.id)?.[0] || f.id;
  const ativos = conferencia.fatos.filter(f => !conferencia.interrompidos.has(f.id)).sort((a,b) => ordem(a)-ordem(b));
  const chaveFato = f => {
    const texto = normal(f.fato);
    if (f.valor !== 'nao') return texto;
    if (f.tipo === 'passado' && /^(?:fumo|fuma|fumar|tabagismo)$/.test(texto)) return 'tabagismo';
    if (f.tipo === 'sintoma') {
      if (/^(?:vomitos?|vomitar|vomitou)$/.test(texto)) return 'vomito';
      if (/^(?:dispneia|falta de ar)$/.test(texto)) return 'falta de ar';
      if (/^(?:cefaleia|dor de cabeca)$/.test(texto)) return 'dor de cabeca';
      if (/^calafrios?$/.test(texto)) return 'calafrio';
      if (/^ardencia (?:para (?:miccao|urinar)|ao urinar)$/.test(texto)) return 'ardencia ao urinar';
    }
    return texto;
  };
  const repetidos = new Map(), alvosDeTempo = new Set(conferencia.tempos.values());
  const fatos = ativos.filter(f => {
    if (conferencia.tempos.has(f.id) || alvosDeTempo.has(f.id) || conferencia.falasIncertas.has(f.id)) return true;
    const anterior = ativos.find(a => a.id !== f.id && ordem(a) < ordem(f) && a.tipo === f.tipo &&
      a.valor === f.valor && chaveFato(a) === chaveFato(f) && !conferencia.tempos.has(a.id) && !conferencia.falasIncertas.has(a.id));
    if (!anterior) return true;
    if (!repetidos.has(anterior.id)) repetidos.set(anterior.id,[]);
    repetidos.get(anterior.id).push(f.id);
    return false;
  });
  const fontesDe = fontes => {
    const ids = new Set(fontes.map(f => f.id));
    for (const id of ids) for (const outro of [...(historia.get(id) || []), ...(repetidos.get(id) || [])]) ids.add(outro);
    return conferencia.fatos.filter(f => ids.has(f.id));
  };
  const cru = base(), frases = [], avisos = [...conferencia.avisos];
  const incluir = (campo, texto, fontes = []) => {
    fontes = fontesDe(fontes);
    frases.push({ campo, texto, fatos: fontes.map(f => f.id), provas: [...new Set(fontes.flatMap(f => f.provas))] });
  };
  const anexar = (frase, texto, fontes) => {
    frase.texto = texto;
    const todos = fontesDe(fontes);
    frase.fatos = [...new Set([...frase.fatos,...todos.map(a => a.id)])];
    frase.provas = [...new Set([...frase.provas,...todos.flatMap(a => a.provas)])];
  };
  // Um sintoma já contido em outra frase não se repete no texto. Ele continua
  // na auditoria, com a própria prova.
  const qualificadores = t => normal(t).match(/\b(?:anteontem|ontem|hoje|agora|quando|ao|sempre|desde|manha|tarde|noite|madrugada|pouco|menos|mais|muito|demais|ate|so|sem|nao|nunca|parece)\b/g) || [];
  // Equivalências de descrição, apenas quando as duas formas têm a mesma prova.
  const equivalentes = t => t
    .replace(/\b(?:agita[cç][aã]o (?:reduzida|diminu[ií]da|menor)|redu[cç][aã]o da agita[cç][aã]o|menos agitad[oa]|mais quiet[oa])\b/gi,'quieto')
    .replace(/\b(?:respostas? presentes?|responsiv[oa]|responde)\b/gi,'responde');
  const palavras = (f, outro) => radicais(f.pedaco === outro.pedaco && f.linha === outro.linha ?
    equivalentes(f.fato) : f.fato);
  const contido = (a, b) => !conferencia.tempos.has(a.id) && !conferencia.falasIncertas.has(a.id) &&
    !conferencia.tempos.has(b.id) && !conferencia.falasIncertas.has(b.id) &&
    qualificadores(a.fato).every(w => qualificadores(b.fato).includes(w)) && [...palavras(a,b)].every(w => palavras(b,a).has(w)) && numeros(a.fato).every(n => numeros(b.fato).includes(n));
  const comTempo = new Set(conferencia.tempos.values());
  const positivos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim').filter((f, i, todos) =>
    !todos.some((o, k) => k !== i && !historia.has(f.id) && !comTempo.has(f.id) && contido(f, o) && (!contido(o, f) || comTempo.has(o.id) || k < i)));
  // Regra do proprietário: remédio que o paciente não tomou não é escrito. O fato segue na conferência.
  const negativos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'nao' && !/^(?:uso de |uso recente de )?(?:rem[eé]dio|medica[cç][aã]o|medicamento|antibi[oó]tico|anti-?\s?inflamat[oó]rio)/i.test(f.fato));
  if (positivos.length) {
    const candidatos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim' && !conferencia.tratamentos.has(f.id) &&
      !conferencia.tempos.has(f.id) && !conferencia.falasIncertas.has(f.id) && queixa(f) && !/^gestante|^gravidez|^gestação/i.test(queixa(f)) &&
      !/^(?:desde quando|ha quanto tempo|faz quanto tempo|quanto tempo dura|quantas vezes)/i.test(normal(f.pergunta || '')));
    const primeiro = candidatos[0];
    const posicao = f => {
      const palavras = [...normal(f.trecho).matchAll(/[a-z]+/g)];
      const rs = radicais(queixa(f));
      return palavras.find(p => rs.has(p[0].slice(0,4)))?.index ?? Infinity;
    };
    const principal = primeiro && candidatos.filter(f => f.pedaco === primeiro.pedaco && f.linha === primeiro.linha)
      .sort((a,b) => posicao(a)-posicao(b))[0];
    incluir('queixa_principal', principal ? queixa(principal) : AUSENTE, principal ? [principal] : []);
    const sujeito = conferencia.sujeitoHda || (mae ? 'Mãe' : acompanhante ? 'Acompanhante' : 'Paciente');
    for (const [i,f] of positivos.entries()) {
      if (conferencia.tempos.has(f.id)) {
        const alvo = conferencia.tempos.get(f.id);
        const anterior = frases.find(a => a.campo === 'hda' && a.fatos.includes(alvo));
        if (anterior) {
          const texto = anterior.texto.replace(/\.$/,'');
          const detalhe = (/^(?:\d+|uma?|duas?|tr[eê]s) vez(?:es)?$/i.test(f.fato) ? ' ' : ', ')+minuscula(f.fato);
          const efeito = /,? e (?:a febre )?baixou$/i;
          anexar(anterior,conferencia.tratamentos.has(alvo) && efeito.test(texto) ?
            texto.replace(efeito,detalhe+(/febre/i.test(fatos.find(a => a.id === alvo)?.pergunta || '') ? ', com redução da febre' : ', e baixou'))+'.' : texto+detalhe+'.',[f]);
        } else incluir('hda','Tempo informado: '+f.fato+'.',[f]);
        continue;
      }
      if (conferencia.falasIncertas.has(f.id)) {
        const termos = conferencia.falasIncertas.get(f.id);
        let t = f.trecho;
        for (const a of [...termos].reverse()) t = t.slice(0,a.inicio)+sugestaoVisivel(a)+t.slice(a.fim);
        t = limpar(t);
        const direta = termos.length && !/\b(?:nao|nunca|nem|sem|acho|parece|talvez|quase|se)\b/.test(normal(f.trecho));
        if (direta) {
          t = t.replace(/^(?:eu )?(?:tenho|sinto|estou com|estou sentindo)\s+/i,'');
          incluir('hda',sujeito+' refere '+minuscula(t)+'.',[f]);
        } else incluir('hda',(i === 0 ? sujeito+' refere: ' : '')+'“'+t+'”.',[f]);
        continue;
      }
      let t = /^(?:vai para|irradia)/i.test(normal(f.pergunta || '')) && /^vai para /i.test(f.trecho) ? limpar(f.trecho).replace(/^vai para /i,'com irradiação para ') : detalhe(f);
      if (conferencia.tratamentos.has(f.id)) t = marcarNomes(t,[f.trecho],true);
      if (/^vermelho$/i.test(t) && /\bpus\b/.test(normal(f.pergunta || ''))) t = 'local vermelho';
      if (/^grudado ao acordar$/i.test(t) && /\bolho\b/.test(normal(f.trecho))) t = 'olho grudado ao acordar';
      if (/^brincando$/i.test(t)) t = 'está brincando';
      if (/^manca$/i.test(t)) t = 'caminha mancando';
      // Medida sem febre é escrita como temperatura, sem interpretar.
      t = t.replace(/^febre de (3[56](?:,\d)?|37(?:,[0-4])?)(?![\d,])/i,'temperatura de $1');
      if (/^ouvido normal$/i.test(t) && /\bouco bem\b/.test(normal(f.trecho))) t = 'audição preservada';
      if (/^parou$/i.test(t) && /\bparou quando eu apertei\b/.test(normal(f.trecho))) t = 'parou com compressão';
      const texto = i === 0 ? minuscula(t) : t[0].toUpperCase()+t.slice(1);
      const pergunta = normal(f.pergunta || '');
      let anterior = frases.filter(a => a.campo === 'hda').at(-1);
      if (/^quanto deu (?:a )?febre/.test(pergunta) && /^febre de \d/i.test(t)) {
        anterior = frases.find(a => a.campo === 'hda' && /\bfebre\b/i.test(a.texto)) || anterior;
        t = t.replace(/^febre de /i,'temperatura de ');
      }
      if (/^comecou quando.*sangramento/.test(pergunta)) anterior = frases.find(a => a.campo === 'hda' && /sangramento/i.test(a.texto)) || anterior;
      if (/^onde comecou/.test(pergunta) && /^início na /i.test(t)) anterior = frases.find(a => a.campo === 'hda') || anterior;
      const anteriorFato = fatos.find(a => a.id === anterior?.fatos.at(-1));
      const mesmoPar = anteriorFato?.pedaco === f.pedaco && anteriorFato.linha === f.linha;
      const valorCurto = /^(?:h[aá] |desde |ontem|hoje|(?:no |de )?(?:fim da tarde|manh[aã]|madrugada|noite)|(?:mais de |cerca de )?\d+ (?:vezes|segundos|minutos|horas)|\d+(?:[,.]\d+)?\s*°|dura |lado |do lado )/i.test(t);
      const complemento = /^(?:qual (?:o )?dedo|qual (?:a )?m[aã]o|qual (?:o )?lado|desde quando|ha quanto tempo|faz quanto tempo|qual dos dois|quando foi|quando aconteceu|quando\?|quando apareceram|estava fazendo o que|comecou quando|ha quantos dias|que horas foi[?!. ]*$|quanto tempo dura|quantas vezes|e todo dia|com que frequencia|e (?:latej|apert|continua)|esta (?:latej|apert)|vai para|melhorou|piora|quanto deu|como e|de 0 a 10|de zero a dez|doi para|tosse seca ou|onde (?:doi|comecou)|e agora, onde)/i.test(pergunta);
      if (anterior && !conferencia.tratamentos.has(f.id) && (!conferencia.tratamentos.has(anteriorFato?.id) || /^melhorou|^piora/.test(pergunta)) && (complemento || mesmoPar && valorCurto)) {
        let base = anterior.texto.replace(/\.$/,'');
        // Complementos de uma pergunta com escala ou de tempo não repetem
        // o nome da queixa. A frase mantém as provas dos dois pares.
        if (/^(?:na )?mão (?:direita|esquerda)$/i.test(t) && /\bmão$/i.test(base)) base += ' '+t.split(' ').at(-1);
        else if (/^ambos os lados$/i.test(t)) base += ' em ambos os lados';
        else if (/^fim da tarde$/i.test(t)) base += ', no fim da tarde';
        else if (/^dura /i.test(t)) base += ', com duração '+t.replace(/^dura /i,'de ');
        else if (/^dor de cabeca latejante$/i.test(normal(t))) base += ', latejante';
        else if (/^tosse com catarro /i.test(t) && /\btosse\b/i.test(base)) base += ', com catarro '+t.replace(/^tosse com catarro /i,'');
        else base += ', '+minuscula(t);
        anexar(anterior,base+'.',[f]);
      } else if (anterior && mesmoPar && comTempo.has(f.id)) {
        anexar(anterior,anterior.texto.replace(/\.$/,'')+' e '+minuscula(t)+'.',[f]);
      } else if (anterior && mesmoPar && /^(?:quente|muco|líquida|estalo|cansa|larga o peito|passou ontem|ambos os lados)$/i.test(t)) {
        const base = anterior.texto.replace(/\.$/,'');
        anexar(anterior,base+(/^ambos os lados$/i.test(t) ? ' em ' : /^(?:quente|larga o peito)$/i.test(t) ? ' e ' : ', ')+minuscula(t)+'.',[f]);
      } else {
        const convertido = conferencia.tratamentos.has(f.id) || t !== limpar(f.fato) && [...verbos.values()].some(v => normal(t) === normal(v) || normal(t).startsWith(normal(v)+' '));
        if (duracao(t)) incluir('hda','Tempo informado: '+t+'.',[f]);
        else incluir('hda', (i === 0 ? sujeito+(convertido ? ' ' : /^(?:ele|ela)\b/i.test(t) ? ' refere que ' : ' refere ') : '')+texto+'.', [f]);
      }
    }
  }
  if (negativos.length) {
    const inicio = !positivos.length && mae ? 'Mãe refere ausência de ' :
      !positivos.length && acompanhante ? 'Acompanhante refere ausência de ' : 'Nega ';
    incluir('hda', inicio + lista(negativos.map(f => minuscula(detalhe(f)))) + '.', negativos);
  }
  if (positivos.length || negativos.length) incluir('hda', 'Sem demais queixas.');
  for (const [tipo, campo] of [['doenca', 'comorbidades'], ['passado', 'antecedentes'], ['remedio', 'medicacoes'], ['alergia', 'alergias']]) {
    for (const f of fatos.filter(f => f.tipo === tipo)) {
      if (tipo === 'remedio' && /^(?:\d+|uma?|duas?|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte)\s+(?:gotas?|comprimidos?|mg|ml)/i.test(normal(f.fato))) {
        const anterior = frases.filter(a => a.campo === campo).at(-1);
        const anteriorFato = fatos.find(a => a.id === anterior?.fatos.at(-1));
        if (anterior && anteriorFato && (anteriorFato.pedaco === f.pedaco && anteriorFato.linha === f.linha-1 || conferencia.ordemPares.get(f.pedaco+'|'+f.linha) === conferencia.ordemPares.get(anteriorFato.pedaco+'|'+anteriorFato.linha)+1) &&
            fatos.filter(a => a.tipo === 'remedio' && a.pedaco === anteriorFato.pedaco && a.linha === anteriorFato.linha).length === 1) {
          anterior.texto = anterior.texto.replace(/ \(dose não informada\)$/,'')+', '+minuscula(detalhe(f));
          anterior.fatos.push(...fontesDe([f]).map(a => a.id));
          anterior.provas = [...new Set([...anterior.provas,...fontesDe([f]).flatMap(a => a.provas)])];
        }
        continue;
      }
      if (tipo === 'remedio' && f.valor === 'nao' && fatos.some(a => a.tipo === 'remedio' && a.valor === 'sim')) {
        avisos.push({ motivo: 'Medicação negada: '+f.fato, fatos: [f.id], provas: f.provas });
        continue;
      }
      const cirurgia = /^(?:operacao|operacoes|cirurgia|cirurgias|operacoes cirurgicas)$/;
      if (tipo === 'passado' && f.valor === 'nao' && cirurgia.test(normal(f.fato))) {
        const anterior = frases.find(a => a.campo === campo && a.texto === 'Nega cirurgias');
        if (anterior) { anterior.fatos.push(f.id); anterior.provas = [...new Set([...anterior.provas,...f.provas])]; }
        else incluir(campo,'Nega cirurgias',[f]);
        continue;
      }
      incluir(campo, (f.valor === 'nao' ? 'Nega ' : '') + detalhe(f), [f]);
    }
  }
  for (const [tipo, campo] of [['idade', 'meta_idade_anos'], ['sexo', 'meta_sexo']]) {
    const dados = fatos.filter(f => f.tipo === tipo && f.valor === 'sim');
    if (new Set(dados.map(f => f.fato)).size === 1) incluir(campo, dados[0].fato, dados);
    else if (dados.length) avisos.push({ motivo: 'Informações diferentes. Confira ' + tipo + '.', fatos: dados.map(f => f.id) });
  }
  for (const f of fatos.filter(f => f.tipo === 'familia')) {
    // Doença de parente consanguíneo entra identificada; contato doente em casa segue só como aviso.
    const parente = /^(?:m[aã]e|pai|irm[aã]o?|av[oôó](?: ou avó)?|ti[oa]|filh[oa]|acompanhante):/i.test(f.fato);
    const herdada = /\b(?:infart|enfart|diabet|pressao alta|hipertens|derrame|avc|cancer|asma|convuls|epileps|morte subita|trombose|lupus|psoriase|enxaqueca|tireoid|glaucoma|cardiopat|problema (?:no coracao|de rim)|doenca renal)/.test(normal(f.fato));
    if (f.valor === 'sim' && parente && herdada) incluir('antecedentes','Antecedente familiar ('+detalhe(f)+')',[f]);
    else avisos.push({ motivo: 'História familiar: ' + detalhe(f), fatos: [f.id], provas: f.provas });
  }
  for (const campo of CAMPOS) {
    const partes = frases.filter(f => f.campo === campo);
    if (partes.length) cru[campo] = partes.map(f => f.texto).join(campo === 'hda' ? ' ' : '; ');
    else incluir(campo, cru[campo]);
  }
  const docs = ajustar(cru, transcricao);
  docs.alergias = cru.alergias;
  // ajustar acrescenta o fechamento da HDA mesmo quando ela está vazia.
  if (!positivos.length && !negativos.length) docs.hda = AUSENTE;
  const audit = frases.map(f => {
    if (f.campo === 'hda' && (f.texto === 'Sem demais queixas.' || f.texto === AUSENTE)) return f;
    const a = f.campo === 'alergias' ? f.texto : ajustar({ ...base(), [f.campo]: f.texto }, transcricao)[f.campo];
    return { ...f, texto: f.campo === 'hda' ? a.replace(/ Sem demais queixas\.$/, '') : a };
  });
  for (const campo of CAMPOS) {
    const partes = audit.filter(f => f.campo === campo);
    if (partes.map(f => f.texto).join(campo === 'hda' ? ' ' : '; ') !== docs[campo]) {
      // Preserve as frases anteriores se o ajuste alterar o campo.
      avisos.push({ motivo: 'Campo alterado pela revisão: ' + campo, fatos: partes.flatMap(f => f.fatos) });
      for (const f of partes) audit.splice(audit.indexOf(f), 1);
      audit.push({ campo, texto: docs[campo], fatos: [...new Set(partes.flatMap(f => f.fatos))], provas: [...new Set(partes.flatMap(f => f.provas))] });
    }
  }
  const resposta = { schema_version: TEXT_API_CONTRACT, result: docs };
  validateCoreTextResponse(resposta);
  return { cru: { schema_version: TEXT_API_CONTRACT, result: cru }, resposta, frases_cruas: frases, frases: audit, avisos,
    revisao: { avisos: [...new Set([...revisar(docs, transcricao), ...avisos.map(a => a.motivo)])], medication_review: reviewMedicationVolume(transcricao, docs.medicacoes.replace(/\s*\[[^\]]+\?\]/g,'')) } };
}

export function prontuarioPorFatos(pedacos, transcricao, aoMontar = () => {}) {
  const conferencia = conferir(pedacos, transcricao);
  aoMontar();
  const { cru, resposta, frases_cruas, frases, avisos, revisao } = montar(conferencia);
  const auditoria = assertValid(FactsOfflineAuditSchema, { schema_version: FACTS_AUDIT_VERSION, sintetico: true, classe: 'desenvolvimento',
    elegivel_avaliacao: false, elegivel_treino: false, confirmado_pelo_medico: false, transcricao_sha256: sha256(conferencia.transcricao),
    fatos: conferencia.fatos, descartes: conferencia.descartes, frases_cruas, frases, avisos });
  return { cru, resposta, revisao, auditoria };
}
