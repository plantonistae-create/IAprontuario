// S8.0 source-fidelity verifier: every generated/extracted statement must be ENTAILED by the source spans it cites. Lexicon-aware (brand->generic, spoken numbers, unit spellings),
// polarity-aware (hedged / negated / third-party spans do not entail an affirmed statement). Rule-based and conservative: anything it cannot prove is UNSUPPORTED (flagged), never silently accepted.
import { normalizeText } from '../../lib/util.mjs';
import * as L from './lexicon.mjs';
import { cleanNorm, findMentions, parseDose } from './extract.mjs';

const has = (hay, needle) => ` ${hay} `.includes(` ${needle} `);
/** Every cited span must be a (filler-tolerant) substring of the source. */
export function spanInSource(span, source) { const s = cleanNorm(span), src = cleanNorm(source); return s.length > 0 && src.includes(s); }

/**
 * @param {{section:string, nome?:string, substancia?:string, status?:string, dose?:string|null, unidade?:string|null, texto?:string, sinal?:string, valor?:string, affirmed?:boolean}} fact
 * @param {string[]} spans cited source spans (verbatim snippets)
 * @param {string} source full source text
 * @returns {{verdict:'ENTAILED'|'UNSUPPORTED'|'CONTRADICTED', reasons:string[]}}
 */
export function verifyFact(fact, spans, source) {
  return createFactVerifier(source)(fact, spans);
}

/** Reuse the normalized source for facts from this consultation only. */
export function createFactVerifier(source) {
  let normalizedSource;
  return (fact, spans) => verifyAgainstSource(fact, spans, () => (normalizedSource ??= cleanNorm(source)));
}

function verifyAgainstSource(fact, spans, getSource) {
  const reasons = [];
  if (!Array.isArray(spans) || !spans.length || spans.some((s) => typeof s !== 'string' || !s.trim())) return { verdict: 'UNSUPPORTED', reasons: ['NO_CITATION'] };
  const normalized = spans.map(cleanNorm);
  const source = getSource();
  if (!normalized.every((s) => s.length > 0 && source.includes(s))) return { verdict: 'UNSUPPORTED', reasons: ['SPAN_NOT_IN_SOURCE'] };
  const norm = normalized.join(' | '), toks = norm.split(' ');
  const sec = fact.section, name = fact.nome ?? fact.substancia;
  if (['medicacoes', 'prescricao', 'nao_usa', 'alergias'].includes(sec) && name && name !== 'qualquer') {
    const ms = findMentions(toks, { index: sec === 'alergias' ? L.ALLERGEN_TO_CANON : L.NAME_TO_GENERIC, fuzzy: false }).filter((m) => m.generic === name);
    if (!ms.length) reasons.push('ENTITY_NOT_IN_SPAN');
    else if ((sec === 'medicacoes' || sec === 'prescricao') && fact.dose !== undefined && fact.dose !== null) {
      const m = ms[0], next = findMentions(toks).find((x) => x.i > m.i), d = parseDose(toks.slice(m.i + m.len, next?.i ?? toks.length));
      if (d.dose !== fact.dose || d.unidade !== (fact.unidade ?? undefined)) reasons.push('DOSE_NOT_ENTAILED');
    }
  } else if (sec === 'alergias' && name === 'qualquer') { if (!/alerg|nego|nada|nenhum/.test(norm)) reasons.push('ENTITY_NOT_IN_SPAN'); }
  else if (sec === 'antecedentes') { const terms = L.ANTECEDENT_ANY[fact.texto] ?? [fact.texto]; if (!terms.some((t) => norm.includes(t))) reasons.push('ENTITY_NOT_IN_SPAN'); }
  else if (sec === 'exame_fisico') { const v = String(fact.valor ?? '').split('/'); const digits = L.numbersToDigits(toks).join(' ').replace(/,/g, ','); if (!v.every((x) => has(digits, x) || has(digits, String(Number(x) / 10)) || digits.includes(x))) { if (!(fact.sinal === 'temperatura' && digits.includes(String(fact.valor).split(',')[0]))) reasons.push('VALUE_NOT_IN_SPAN'); } }
  else if (sec === 'exames_solicitados') { const variants = L.EXAM_VARIANTS[fact.nome] ?? [fact.nome]; if (!variants.some((v) => norm.includes(v))) reasons.push('ENTITY_NOT_IN_SPAN'); }
  if (reasons.length) return { verdict: 'UNSUPPORTED', reasons };
  // polarity: an affirmed statement is contradicted by a hedged / negated / third-party span
  const affirmed = fact.affirmed ?? (sec === 'medicacoes' || sec === 'prescricao' || (sec === 'alergias' && fact.status !== 'negada') || sec === 'antecedentes');
  if (affirmed && (sec === 'medicacoes' || sec === 'alergias' || sec === 'antecedentes')) {
    const loc = normalized[0].replace(/\bnao espera\b/g, ' ');
    if (L.HEDGE_RE.test(loc)) reasons.push('SPAN_HEDGED');
    if (sec === 'medicacoes' && (L.NEG_MED_RE.test(loc) || (L.FAMILY_RE.test(loc) && !/\bmedico\b/.test(loc)))) reasons.push('SPAN_NEGATED_OR_THIRD_PARTY');
    if (sec === 'alergias' && fact.status === 'presente' && /\b(nao|nunca|nego|sem)\b/.test(loc.replace(/\bnao sei\b/, ' '))) reasons.push('SPAN_NEGATED');
    if (sec === 'antecedentes' && L.FAMILY_RE.test(loc)) reasons.push('SPAN_THIRD_PARTY');
  }
  if (sec === 'nao_usa' && !(L.NEG_MED_RE.test(norm) || L.FAMILY_RE.test(norm))) reasons.push('NEGATION_NOT_IN_SPAN');
  return reasons.length ? { verdict: 'CONTRADICTED', reasons } : { verdict: 'ENTAILED', reasons: [] };
}

/** Lexicon-aware drop-in for diverse-eval's `supported` option: trace the item's entity in the (clean) source. */
export function isSupportedLex(item, source) {
  const sup = item.support;
  if (typeof sup !== 'string' || !sup.trim()) return false;
  if (!spanInSource(sup, source)) return false;
  const name = item.nome ?? item.substancia;
  if (!name || name === 'qualquer') return true;
  const toks = cleanNorm(sup).split(' ');
  return findMentions(toks, { index: L.ALLERGEN_TO_CANON, fuzzy: false }).some((m) => m.generic === name) || (item.texto !== undefined);
}

/** Verify every item of a v2 output against its own citation. @returns {{items:object[], summary:{total:number, entailed:number, unsupported:number, contradicted:number}}} */
export function verifyOutput(out, source) {
  const verify = createFactVerifier(source);
  const rows = [], push = (section, x, fact) => rows.push({ section, key: fact.nome ?? fact.substancia ?? fact.texto ?? `${fact.sinal} ${fact.valor}`, ...verify({ section, ...fact }, x.support ? [x.support].flat() : []) });
  for (const x of out.medicacoes ?? []) push('medicacoes', x, x);
  for (const x of out.prescricao ?? []) push('prescricao', x, x);
  for (const x of out.alergias ?? []) push('alergias', x, x);
  for (const x of out.antecedentes ?? []) push('antecedentes', x, x);
  for (const x of out.nao_usa ?? []) push('nao_usa', x, x);
  for (const x of out.exame_fisico ?? []) push('exame_fisico', x, x);
  for (const x of out.exames_solicitados ?? []) push('exames_solicitados', x, x);
  const c = (v) => rows.filter((r) => r.verdict === v).length;
  return { items: rows, summary: { total: rows.length, entailed: c('ENTAILED'), unsupported: c('UNSUPPORTED'), contradicted: c('CONTRADICTED') } };
}
export { normalizeText };
