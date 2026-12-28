import { ajustar, revisar, CAMPOS } from '../../core-texto-local/ajustar.mjs';
import { TEXT_API_CONTRACT, validateCoreTextResponse } from '../../../supabase/functions/_shared/nexa-core-text-adapter.mjs';
import { reviewMedicationVolume } from '../../../supabase/functions/_shared/nexa-medication-review.mjs';
import { FACTS_AUDIT_VERSION, FactsOfflineAuditSchema } from '../../../core/schemas/radar-record.mjs';
import { assertValid } from '../../../core/schemas/engine.mjs';
import { sha256 } from '../../../core/lib/util.mjs';
import { conferir, normal, numeros, provaMedicamento, radicais } from './conferir.mjs';
import { marcarNomes } from './nomes-ouvidos.mjs';

const AUSENTE = 'NÃO RELATADO NA CONSULTA';
const base = () => Object.fromEntries(CAMPOS.map(k => [k, k === 'meta_idade_anos' ? '' : k === 'meta_sexo' ? 'INDETERMINADO' : AUSENTE]));
const limpar = t => t.trim().replace(/[.;]+$/, '');
const minuscula = t => t[0].toLocaleLowerCase('pt-BR') + t.slice(1);
function queixa(f) {
  const texto = limpar(f.fato).replace(/^reclama(?:ndo)? d([aeo]) /i, (_,g) => g === 'o' ? 'queixa no ' : 'queixa na ').replace(/^(?:paciente refere |paciente relata |eu |estou com |sinto |tenho |minha |meu |um[a]? |apareceram |começou com )+/i,'')
    .replace(/^torceu o |^torci o /i,'torção do ').replace(/^garganta dolorosa/i,'dor de garganta')
    .split(/[,;.]|\b(?:desde|h[aá]|faz|ontem|hoje|anteontem|come[cç]ou|jogando|do lado|quando|que)(?=\s|$)/i)[0].trim().replace(/\s+(?:de|da|do|no|na|em|com|e|que|para)$/i,'');
  if (/^(?:ja |já )?(?:tem|faz|desde|ha|há|uma?|duas?|\d+)\b/i.test(texto)) return '';
  return texto;
}
const lista = itens => itens.length < 2 ? itens.join('') : itens.slice(0, -1).join(', ') + ' e ' + itens.at(-1);
const dose = /\b(?:mg|mcg|g|ml|ui|miligramas?|microgramas?|gramas?|mililitros?|gotas?|comprimidos?)\b/i;
const horario = /(?:[àa] noite|(?:de|pela) manhã|[àa] tarde|(?:no|depois do) almoço|antes de dormir|de \d+ (?:em|e) \d+ horas|\d+ vezes ao dia)\b/i;
const verbos = new Map(Object.entries({ consegui:'conseguiu', consigo:'consegue', ouço:'ouve', lavei:'lavou', sou:'é',
  tomei:'tomou', tomo:'toma', uso:'usa', usei:'usou', senti:'sentiu', sinto:'sente', tive:'teve', tenho:'tem',
  comi:'comeu', bebi:'bebeu', coloquei:'colocou', passei:'passou', fiquei:'ficou', estou:'está', estava:'estava',
  cortei:'cortou', fiz:'fez', caí:'caiu', bati:'bateu', torci:'torceu', vomitei:'vomitou', acordei:'acordou',
  comecei:'começou', parei:'parou', operei:'operou', tirei:'tirou', esqueci:'esqueceu' }));
function terceiraPessoa(t, f) {
  const literal = trecho => normal(limpar(f.trecho)).includes(normal(trecho));
  const converter = (frase, inicio = true) => {
    const m = frase.match(/^(?:eu\s+)?(?:(?:n[aã]o|j[aá]|s[oó]|ainda|tamb[eé]m)\s+)*([\p{L}]+)/iu);
    const verbo = m?.[1].toLowerCase();
    if (!verbo) return frase;
    if (verbos.has(verbo)) {
      if (verbo === 'sou' && /^sou (?:canhot[oa]|destr[oa])$/i.test(frase)) return frase.slice(4);
      return frase.replace(/^eu\s+/i,'').replace(new RegExp('(?<![\\p{L}])'+verbo+'(?![\\p{L}])','iu'), verbos.get(verbo));
    }
    if (!literal(frase)) return frase;
    // Se não souber conjugar uma fala literal, conserva as palavras entre aspas.
    const nominal = /^(?:[oa]s?|uma?|\d+|dor|febre|tosse|dedo|lado|corte|sangue|xixi|h[aá]|faz)\b/i.test(frase);
    const primeiraPessoa = /^eu\b/i.test(frase) || /(?:ei|[uú]i|[ií]|ç[oô])$/i.test(verbo);
    const incerta = inicio && !nominal && normal(limpar(f.trecho)) === normal(frase) &&
      (f.origem === 'regra' || /[oíi]$/i.test(verbo) && frase.includes(' '));
    return primeiraPessoa || incerta ? '“'+frase+'”' : frase;
  };
  const texto = converter(t);
  if (texto.startsWith('“')) return texto;
  return texto.replace(/(,\s*|\b(?:mas|quando|porque|e)\s+)([^,;]+)/giu, (_,ligacao,frase) => ligacao+converter(frase,false));
}
function detalhe(f) {
  let t = limpar(f.fato).replace(/\b(?:desde )?anteontem\b/gi, 'há 2 dias');
  if (f.tipo === 'sintoma' && f.valor === 'sim') t = t.replace(/^torceu o pé/i,'torção do pé').replace(/^reclama(?:ndo)? d([aeo]) /i, (_,g) => g === 'o' ? 'queixa no ' : 'queixa na ').replace(/^vomitou\b/i, 'vômitos').replace(/^(?:eu )?torci\b/i, 'torção de').replace(/^torção de o\b/i, 'torção do').replace(/lado esquerda/g, 'lado esquerdo');
  if (f.tipo === 'sintoma' && f.valor === 'sim' && f.origem === 'modelo') t = t.replace(/\bcomeçou\b/gi, 'com início').replace(/\bcom fala muito\b/gi, 'ao falar bastante').replace(/\bcólica piora\b/gi, 'cólica com piora').replace(/\bevacuação líquida\b/gi, 'fezes líquidas');
  if (f.valor === 'nao') return t.replace(/^nega\s+/i, '').replace(/^bateu a cabeça/i,'batida na cabeça').replace(/^fumar?$|^fuma\b.*/i,'tabagismo')
    .replace(/^vomit(?:ar|ou)$/i,'vômitos').replace(/^já teve isso antes$/i,'episódio semelhante anterior');
  if (f.tipo === 'sintoma' && /^(?:vai|irradia) até\b/i.test(f.trecho)) t = t.replace(/\blocalizada na\b/i, 'até a').replace(/\blocalizada no\b/i, 'até o');
  if (f.tipo === 'passado') {
    const lados = [...new Set(normal(f.trecho).match(/\b(?:direit[oa]|esquerd[oa])\b/g) || [])];
    if (lados.length === 1 && !/\b(?:direit|esquerd)/.test(normal(t))) t += ' (lado ' + (lados[0].startsWith('direit') ? 'direito' : 'esquerdo') + ')';
  }
  if (f.tipo === 'remedio') {
    if (!dose.test(t) && !numeros(t).length) t += ' (dose não informada)';
    const prova = provaMedicamento(t, f.trecho);
    const h = prova.match(horario)?.[0];
    if (h && !horario.test(t)) t += ', ' + h;
  }
  if (['remedio','alergia'].includes(f.tipo)) return marcarNomes(t, /^(?:sim|isso|exatamente|correto)[.! ]*$/i.test(f.trecho) ? [f.trecho,f.pergunta || ''] : [f.trecho]);
  return terceiraPessoa(t,f);
}

// Cada unidade de texto tem seus IDs e as provas originais. As frases de
// fechamento e os campos vazios são convenções do contrato, sem fato clínico.
export function montar(conferencia) {
  const { transcricao, mae, acompanhante } = conferencia;
  const fatos = conferencia.fatos.filter(f => !conferencia.interrompidos.has(f.id));
  const cru = base(), frases = [], avisos = [...conferencia.avisos];
  const incluir = (campo, texto, fontes = []) => {
    frases.push({ campo, texto, fatos: fontes.map(f => f.id), provas: [...new Set(fontes.flatMap(f => f.provas))] });
  };
  // Um sintoma já contido em outra frase não se repete no texto. Ele continua
  // na auditoria, com a própria prova.
  const quando = t => normal(t).match(/\b(?:anteontem|ontem|hoje|agora|quando|ao|sempre|desde|manha|tarde|noite|madrugada)\b/g) || [];
  const contido = (a, b) => quando(a.fato).every(w => quando(b.fato).includes(w)) && [...radicais(a.fato)].every(w => radicais(b.fato).has(w)) && numeros(a.fato).every(n => numeros(b.fato).includes(n));
  const positivos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim').filter((f, i, todos) =>
    !todos.some((o, k) => k !== i && contido(f, o) && (!contido(o, f) || k < i)));
  const negativos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'nao');
  if (positivos.length) {
    const principal = positivos.find(f => queixa(f) && !/^(?:desde quando|ha quanto tempo|faz quanto tempo)/i.test(normal(f.pergunta || '')));
    incluir('queixa_principal', principal ? queixa(principal) : AUSENTE, principal ? [principal] : []);
    const sujeito = conferencia.sujeitoHda || (mae ? 'Mãe' : acompanhante ? 'Acompanhante' : 'Paciente');
    for (const [i,f] of positivos.entries()) {
      const t = /^(?:vai para|irradia)/i.test(normal(f.pergunta || '')) && /^vai para /i.test(f.trecho) ? limpar(f.trecho).replace(/^vai para /i,'com irradiação para ') : detalhe(f);
      const texto = i === 0 ? minuscula(t) : t[0].toUpperCase()+t.slice(1);
      const complemento = /^(?:qual (?:o )?dedo|qual (?:a )?m[aã]o|qual (?:o )?lado|desde quando|ha quanto tempo|faz quanto tempo|qual dos dois|e (?:latej|apert|continua)|esta (?:latej|apert)|vai para|melhorou|piora|quanto deu|como e|de 0 a 10|de zero a dez|doi para|tosse seca ou)/i.test(normal(f.pergunta || ''));
      if (i > 0 && complemento) {
        const anterior = frases.filter(a => a.campo === 'hda').at(-1);
        anterior.texto = anterior.texto.replace(/\.$/,'')+', '+minuscula(t)+'.';
        anterior.fatos.push(f.id);
        anterior.provas = [...new Set([...anterior.provas,...f.provas])];
      } else {
        const convertido = t !== limpar(f.fato) && [...verbos.values()].some(v => normal(t) === normal(v) || normal(t).startsWith(normal(v)+' '));
        incluir('hda', (i === 0 ? sujeito+(convertido ? ' ' : ' refere ') : '')+texto+'.', [f]);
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
        if (anterior && anteriorFato?.pedaco === f.pedaco && anteriorFato.linha === f.linha-1 &&
            fatos.filter(a => a.tipo === 'remedio' && a.pedaco === f.pedaco && a.linha === f.linha-1).length === 1) {
          anterior.texto = anterior.texto.replace(/ \(dose não informada\)$/,'')+', '+minuscula(detalhe(f));
          anterior.fatos.push(f.id);
          anterior.provas = [...new Set([...anterior.provas,...f.provas])];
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
  for (const f of fatos.filter(f => f.tipo === 'familia')) avisos.push({ motivo: 'História familiar: ' + detalhe(f), fatos: [f.id], provas: f.provas });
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
      audit.push({ campo, texto: docs[campo], fatos: [], provas: [] });
    }
  }
  const resposta = { schema_version: TEXT_API_CONTRACT, result: docs };
  validateCoreTextResponse(resposta);
  return { cru: { schema_version: TEXT_API_CONTRACT, result: cru }, resposta, frases_cruas: frases, frases: audit, avisos,
    revisao: { avisos: [...revisar(docs, transcricao), ...avisos.map(a => a.motivo)], medication_review: reviewMedicationVolume(transcricao, docs.medicacoes.replace(/\s*\[[^\]]+\?\]/g,'')) } };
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
