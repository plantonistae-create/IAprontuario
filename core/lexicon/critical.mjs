// Critical-token extraction over normalized text: medicamento, dose, unidade, negacao, numero, exame, alergia.
import { normalizeText } from '../lib/util.mjs';
import { DRUG_SET, UNIT_SET, EXAM_SET, NEG_SET, ALLERGY_SET } from './pt-br.mjs';
export const CATEGORIES = ['medicamento', 'dose', 'unidade', 'negacao', 'numero', 'exame', 'alergia'];
/** Tokenize normalized text: numbers (with decimal comma), words and %. @param {string} text @returns {string[]} */
export function tokenize(text) { return normalizeText(text).match(/\d+(?:,\d+)?|[a-z]+|%/g) ?? []; }
const isNum = (t) => /^\d+(?:,\d+)?$/.test(t);
/** @param {string} text @returns {Record<string,string[]>} category -> list of critical tokens (dose = "<n> <unit>") */
export function extractCritical(text) {
  const toks = tokenize(text), out = Object.fromEntries(CATEGORIES.map((c) => [c, []]));
  toks.forEach((t, i) => {
    if (DRUG_SET.has(t)) out.medicamento.push(t);
    else if (UNIT_SET.has(t)) out.unidade.push(t);
    else if (NEG_SET.has(t)) out.negacao.push(t);
    else if (EXAM_SET.has(t)) out.exame.push(t);
    else if (ALLERGY_SET.has(t)) out.alergia.push(t);
    else if (isNum(t)) { if (UNIT_SET.has(toks[i + 1] ?? '') && !['bpm', '%'].includes(toks[i + 1])) out.dose.push(`${t} ${toks[i + 1]}`); else out.numero.push(t); }
  });
  return out;
}
