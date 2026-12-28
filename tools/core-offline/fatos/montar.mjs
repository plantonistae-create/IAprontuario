import { ajustar, revisar, CAMPOS } from '../../core-texto-local/ajustar.mjs';
import { TEXT_API_CONTRACT, validateCoreTextResponse } from '../../../supabase/functions/_shared/nexa-core-text-adapter.mjs';
import { reviewMedicationVolume } from '../../../supabase/functions/_shared/nexa-medication-review.mjs';
import { FACTS_AUDIT_VERSION, FactsOfflineAuditSchema } from '../../../core/schemas/radar-record.mjs';
import { assertValid } from '../../../core/schemas/engine.mjs';
import { DRUGS } from '../../../core/lexicon/pt-br.mjs';
import { sha256 } from '../../../core/lib/util.mjs';
import { conferir, normal, numeros, provaMedicamento } from './conferir.mjs';

const AUSENTE = 'NÃO RELATADO NA CONSULTA';
const base = () => Object.fromEntries(CAMPOS.map(k => [k, k === 'meta_idade_anos' ? '' : k === 'meta_sexo' ? 'INDETERMINADO' : AUSENTE]));
const limpar = t => t.trim().replace(/[.;]+$/, '');
const minuscula = t => t[0].toLocaleLowerCase('pt-BR') + t.slice(1);
function queixa(f) {
  return limpar(f.fato).replace(/^(?:eu |estou com |sinto |tenho |minha |meu |um[a]? )+/i,'')
    .replace(/^torceu o |^torci o /i,'torção do ').replace(/^garganta dolorosa/i,'dor de garganta')
    .split(/[,;.]|\b(?:desde|h[aá]|faz|ontem|hoje|anteontem|come[cç]ou|jogando|do lado)(?=\s|$)/i)[0].trim().split(/\s+/).slice(0,6).join(' ');
}
const lista = itens => itens.length < 2 ? itens.join('') : itens.slice(0, -1).join(', ') + ' e ' + itens.at(-1);
const dose = /\b(?:mg|mcg|g|ml|ui|miligramas?|microgramas?|gramas?|mililitros?|gotas?|comprimidos?)\b/i;
const horario = /(?:[àa] noite|(?:de|pela) manhã|[àa] tarde|(?:no|depois do) almoço|antes de dormir|de \d+ (?:em|e) \d+ horas|\d+ vezes ao dia)\b/i;
function detalhe(f) {
  let t = limpar(f.fato).replace(/\b(?:desde )?anteontem\b/gi, 'há 2 dias');
  if (f.tipo === 'sintoma' && f.valor === 'sim') t = t.replace(/^torceu o pé/i,'torção do pé').replace(/^reclama (?:da|de) /i, 'queixa na ').replace(/^vomitou\b/i, 'vômitos').replace(/^(?:eu )?torci\b/i, 'torção de').replace(/^torção de o\b/i, 'torção do').replace(/lado esquerda/g, 'lado esquerdo');
  if (f.tipo === 'sintoma' && f.valor === 'sim') t = t.replace(/\bcomeçou\b/gi, 'com início').replace(/\bcom fala muito\b/gi, 'ao falar bastante').replace(/\bcólica piora\b/gi, 'cólica com piora').replace(/\bevacuação líquida\b/gi, 'fezes líquidas');
  if (f.valor === 'nao') return t.replace(/^nega\s+/i, '');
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
  if (f.tipo === 'alergia' && DRUGS.filter(n => new RegExp('\\b' + n + '\\b').test(normal(f.trecho))).length <= 1 && !/inch|edema|mancha|placa|coceira|urticaria|anafilax/i.test(normal(t))) {
    const reacao = f.trecho.match(/\b(?:lábios|rosto|olhos|língua|pele) (?:ficou |ficaram )?inchad[oa]s?\b|\b(?:manchas|placas)(?: (?:vermelhas|roxas))?(?: no [\p{L}]+)?\b|\b(?:coceira|urticária|anafilaxia)\b/iu)?.[0];
    if (reacao) t += ' (' + reacao + ')';
    else if (!DRUGS.some(n => new RegExp('\\b' + n + '\\b').test(normal(f.trecho)))) {
      const ditas = f.trecho.split(/[,;]/).slice(1).join(',').trim();
      if (ditas && !normal(t).includes(normal(limpar(ditas)))) t += ' (relato: “' + limpar(ditas) + '”)';
    }
  }
  return t;
}

// Cada unidade de texto tem seus IDs e as provas originais. As frases de
// fechamento e os campos vazios são convenções do contrato, sem fato clínico.
export function montar(conferencia) {
  const { fatos, transcricao, mae, acompanhante } = conferencia;
  const cru = base(), frases = [], avisos = [...conferencia.avisos];
  const incluir = (campo, texto, fontes = []) => {
    frases.push({ campo, texto, fatos: fontes.map(f => f.id), provas: [...new Set(fontes.flatMap(f => f.provas))] });
  };
  const positivos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'sim');
  const negativos = fatos.filter(f => f.tipo === 'sintoma' && f.valor === 'nao');
  if (positivos.length) {
    incluir('queixa_principal', queixa(positivos[0]) || AUSENTE, [positivos[0]]);
    const sujeito = mae ? 'Mãe' : acompanhante ? 'Acompanhante' : 'Paciente';
    for (const [i,f] of positivos.entries()) {
      const t = detalhe(f);
      const trecho = conferencia.avisos.some(a => a.pedaco === f.pedaco && a.linha === f.linha && a.motivo.startsWith('Confira o trecho preservado:') && normal(f.trecho).includes(normal(limpar(f.fato))));
      const texto = trecho ? '“'+limpar(f.fato)+'”' : i === 0 ? minuscula(t) : t[0].toUpperCase()+t.slice(1);
      if (i === 1 && !trecho && /^dor ao /i.test(t)) {
        const anterior = frases.at(-1);
        anterior.texto = anterior.texto.replace(/\.$/,'')+', com '+minuscula(t)+'.';
        anterior.fatos.push(f.id);
        anterior.provas = [...new Set([...anterior.provas,...f.provas])];
      } else incluir('hda', (i === 0 ? sujeito+' refere ' : '')+texto+'.', [f]);
    }
  }
  if (negativos.length) incluir('hda', 'Nega ' + lista(negativos.map(f => minuscula(detalhe(f)))) + '.', negativos);
  if (positivos.length || negativos.length) incluir('hda', 'Sem demais queixas.');
  for (const [tipo, campo] of [['doenca', 'comorbidades'], ['passado', 'antecedentes'], ['remedio', 'medicacoes'], ['alergia', 'alergias']]) {
    for (const f of fatos.filter(f => f.tipo === tipo)) incluir(campo, (f.valor === 'nao' ? 'Nega ' : '') + detalhe(f), [f]);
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
  // ajustar acrescenta o fechamento da HDA mesmo quando ela está vazia.
  if (!positivos.length && !negativos.length) docs.hda = AUSENTE;
  const audit = frases.map(f => {
    if (f.campo === 'hda' && (f.texto === 'Sem demais queixas.' || f.texto === AUSENTE)) return f;
    const a = ajustar({ ...base(), [f.campo]: f.texto }, transcricao)[f.campo];
    return { ...f, texto: f.campo === 'hda' ? a.replace(/ Sem demais queixas\.$/, '') : a };
  });
  for (const campo of CAMPOS) {
    const partes = audit.filter(f => f.campo === campo);
    if (partes.map(f => f.texto).join(campo === 'hda' ? ' ' : '; ') !== docs[campo]) {
      // Ex.: a trava de alergia retirou a negativa. Preserve as frases antes do ajuste separadamente.
      avisos.push({ motivo: 'Campo alterado pela revisão: ' + campo, fatos: partes.flatMap(f => f.fatos) });
      for (const f of partes) audit.splice(audit.indexOf(f), 1);
      audit.push({ campo, texto: docs[campo], fatos: [], provas: [] });
    }
  }
  const resposta = { schema_version: TEXT_API_CONTRACT, result: docs };
  validateCoreTextResponse(resposta);
  return { cru: { schema_version: TEXT_API_CONTRACT, result: cru }, resposta, frases_cruas: frases, frases: audit, avisos,
    revisao: { avisos: [...revisar(docs, transcricao), ...avisos.map(a => a.motivo)], medication_review: reviewMedicationVolume(transcricao, docs.medicacoes) } };
}

export function prontuarioPorFatos(pedacos) {
  const conferencia = conferir(pedacos);
  const { cru, resposta, frases_cruas, frases, avisos, revisao } = montar(conferencia);
  const auditoria = assertValid(FactsOfflineAuditSchema, { schema_version: FACTS_AUDIT_VERSION, sintetico: true, classe: 'desenvolvimento',
    elegivel_avaliacao: false, elegivel_treino: false, confirmado_pelo_medico: false, transcricao_sha256: sha256(conferencia.transcricao),
    fatos: conferencia.fatos, descartes: conferencia.descartes, frases_cruas, frases, avisos });
  return { cru, resposta, revisao, auditoria };
}
